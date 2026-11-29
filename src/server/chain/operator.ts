import { and, eq, inArray, sql } from "drizzle-orm";
import { type Address, type Hex, encodeFunctionData, getAddress, keccak256, parseGwei } from "viem";
import { privateKeyToAccount } from "viem/accounts";

import { CHAIN, REFUND_REASON } from "@/config/constants";
import { serverEnv } from "@/config/env";
import { db, pool } from "@/server/db/client";
import { chainTxs } from "@/server/db/schema";
import type { OperatorJob } from "@/server/jobs/queues";
import { orderById } from "@/server/orders/transition";

import { todokuEscrowAbi as escrowAbi } from "@/lib/abi/escrow";
import { publicClient } from "./client";
import { decodeEscrowLogs, processPendingEvents, storeEvents } from "./escrow-events";
import { activeChainId } from "./network";

/**
 * The operator signing lane: release and refund, one transaction at a time.
 *
 * - One advisory lock per signer key, so two processes never pick the same nonce.
 * - The signed raw transaction is written to chain_txs before it is broadcast. After a crash the job runs again,
 *   finds the row and rebroadcasts the same bytes, so the same release can never be sent twice with two nonces.
 * - Before signing, the contract is asked whether the order is still Held; an order that was reclaimed or already
 *   settled is skipped.
 */

const HELD = 1; // TodokuEscrow.Status.Held
const RECEIPT_TIMEOUT_MS = 90_000;

export type Lane = "operator" | "feed" | "rewards" | "welcome";

function account(lane: Lane = "operator") {
  const env = serverEnv();
  if (lane === "rewards") {
    // Cashback and referral payouts only ever come from the rewards wallet's capped float, never the operator.
    if (!env.REWARDS_KEY) throw new Error("REWARDS_KEY is not configured");
    return privateKeyToAccount(env.REWARDS_KEY as Hex);
  }
  if (lane === "welcome") {
    // Free first bills are paid from the welcome wallet's own float (S3), funded separately from everything else.
    if (!env.WELCOME_KEY) throw new Error("WELCOME_KEY is not configured");
    return privateKeyToAccount(env.WELCOME_KEY as Hex);
  }
  const key = lane === "feed" && env.FEED_KEY ? env.FEED_KEY : env.OPERATOR_KEY;
  if (!key) throw new Error("OPERATOR_KEY is not configured");
  return privateKeyToAccount(key as Hex);
}

/** The address a lane signs from (the rewards wallet's balance is what payouts can spend). */
export function laneAddress(lane: Lane): Address {
  return account(lane).address;
}

function escrowAddress(): Address {
  const address = serverEnv().ESCROW_ADDRESS;
  if (!address) throw new Error("ESCROW_ADDRESS is not configured");
  return getAddress(address);
}

export function operatorAddress(): Address {
  return account().address;
}

function lockKey(signer: string): number {
  // A stable 31-bit key per signer address.
  return Number.parseInt(signer.slice(2, 9), 16) & 0x7fffffff;
}

/** Callers queue here, in this process, before taking a connection: only one of them ever waits on the database lock. */
const localQueue = new Map<string, Promise<void>>();

async function withSignerLock<T>(signer: string, fn: () => Promise<T>): Promise<T> {
  const before = localQueue.get(signer) ?? Promise.resolve();
  let done!: () => void;
  const mine = new Promise<void>((resolve) => (done = resolve));
  const tail = before.then(() => mine);
  localQueue.set(signer, tail);
  await before;
  try {
    return await withDbSignerLock(signer, fn);
  } finally {
    done();
    if (localQueue.get(signer) === tail) localQueue.delete(signer);
  }
}

async function withDbSignerLock<T>(signer: string, fn: () => Promise<T>): Promise<T> {
  const conn = await pool().connect();
  try {
    await conn.query("select pg_advisory_lock($1)", [lockKey(signer)]);
    try {
      return await fn();
    } finally {
      await conn.query("select pg_advisory_unlock($1)", [lockKey(signer)]);
    }
  } finally {
    conn.release();
  }
}

function isAlreadyKnown(error: unknown): boolean {
  const message = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
  return ["already known", "known transaction", "nonce too low", "already imported", "tx already in mempool"].some((m) =>
    message.includes(m),
  );
}

type TxRow = typeof chainTxs.$inferSelect;

/** Broadcasts (or rebroadcasts) a stored transaction and waits for its receipt. */
async function settle(row: TxRow, escrow: Address): Promise<"confirmed" | "reverted"> {
  const client = publicClient();
  try {
    await client.sendRawTransaction({ serializedTransaction: row.rawTx as Hex });
  } catch (error) {
    if (!isAlreadyKnown(error)) throw error;
  }
  await db().update(chainTxs).set({ status: "broadcast", updatedAt: new Date() }).where(eq(chainTxs.id, row.id));

  const receipt = await client.waitForTransactionReceipt({
    hash: row.txHash as Hex,
    timeout: RECEIPT_TIMEOUT_MS,
    pollingInterval: CHAIN.receiptPollMs,
  });
  const status = receipt.status === "success" ? "confirmed" : "reverted";
  await db()
    .update(chainTxs)
    .set({ status, blockNumber: receipt.blockNumber, updatedAt: new Date() })
    .where(eq(chainTxs.id, row.id));

  if (status === "confirmed") {
    await storeEvents(decodeEscrowLogs(receipt.logs, escrow));
    await processPendingEvents();
  }
  return status;
}

/** Rebroadcasts anything this signer signed but never saw confirmed (after a crash), oldest nonce first. */
async function flushPending(signer: string, escrow: Address): Promise<void> {
  const pending = await db()
    .select()
    .from(chainTxs)
    .where(and(eq(chainTxs.signer, signer), inArray(chainTxs.status, ["signed", "broadcast"])))
    .orderBy(chainTxs.nonce);
  for (const row of pending) {
    console.warn(`[operator] rebroadcasting ${row.purpose} ${row.refId} (nonce ${row.nonce})`);
    await settle(row, escrow);
  }
}

export type OperatorResult = "confirmed" | "skipped";

export async function runOperatorJob(job: OperatorJob): Promise<OperatorResult | "void"> {
  // Drops have their own transactions, signed on the same lane.
  if (job.action === "claim") return (await import("@/server/drops")).runDropClaim(job.orderId);
  if (job.action === "reclaim_pot") return (await import("@/server/drops")).runPotReturn(job.orderId);
  const order = await orderById(job.orderId);
  if (!order) return "skipped";
  const wantStatus = job.action === "release" ? "delivered" : "failed";
  if (order.status !== wantStatus) return "skipped";

  const escrow = escrowAddress();
  if (order.escrowAddress !== escrow.toLowerCase()) {
    console.error(`[operator] order ${order.id} belongs to another escrow (${order.escrowAddress})`);
    return "skipped";
  }
  const signer = account();
  const signerAddress = signer.address.toLowerCase();

  return withSignerLock(signerAddress, async () => {
    await flushPending(signerAddress, escrow);

    // Already sent for this order? Then it was settled above (or confirmed earlier).
    const [existing] = await db()
      .select()
      .from(chainTxs)
      .where(and(eq(chainTxs.purpose, job.action), eq(chainTxs.refId, order.id)))
      .limit(1);
    if (existing?.status === "confirmed") {
      await processPendingEvents();
      return "confirmed";
    }
    if (existing?.status === "reverted") {
      // Keep the failed attempt for the record under another ref, so a fresh attempt can be written.
      await db()
        .update(chainTxs)
        .set({ refId: `${order.id}#${existing.nonce}` })
        .where(eq(chainTxs.id, existing.id));
    }

    const client = publicClient();
    const onChain = await client.readContract({
      address: escrow,
      abi: escrowAbi,
      functionName: "getOrder",
      args: [order.chainOrderId as Hex],
    });
    if (Number(onChain.status) !== HELD) {
      console.warn(`[operator] order ${order.id} is no longer held on chain (status ${onChain.status}); skipping`);
      await processPendingEvents();
      return "skipped";
    }

    const data =
      job.action === "release"
        ? encodeFunctionData({ abi: escrowAbi, functionName: "release", args: [order.chainOrderId as Hex] })
        : encodeFunctionData({
            abi: escrowAbi,
            functionName: "refund",
            args: [order.chainOrderId as Hex, job.reason ?? REFUND_REASON.providerFailed],
          });

    const row = await signAndStore({ signer, purpose: job.action, refId: order.id, to: escrow, data });
    const status = await settle(row, escrow);
    if (status === "reverted") throw new Error(`${job.action} reverted for order ${order.id} (tx ${row.txHash})`);
    console.log(`[operator] ${job.action} confirmed for order ${order.id} (tx ${row.txHash})`);
    return "confirmed";
  });
}

/**
 * Simulates, signs and stores one operator transaction (the caller holds the signer lock). Nothing is broadcast
 * here: the stored row is what `settle` sends, so a crash between the two is recovered by `flushPending`.
 */
async function signAndStore(input: {
  signer: ReturnType<typeof account>;
  lane?: Lane;
  purpose: string;
  refId: string;
  to: Address;
  data: Hex;
  /** QIE sent with the call (reward payouts). */
  value?: bigint;
}): Promise<TxRow> {
  const client = publicClient();
  const { signer, to, data } = input;
  const value = input.value ?? 0n;
  // Simulate first: a paused contract or a missing role reverts here, before anything is signed.
  await client.call({ account: signer.address, to, data, value });
  const estimate = await client.estimateGas({ account: signer.address, to, data, value });
  const nonce = await client.getTransactionCount({ address: signer.address, blockTag: "pending" });

  const rawTx = await signer.signTransaction({
    type: "eip1559",
    chainId: activeChainId(),
    to,
    data,
    value,
    nonce,
    gas: (estimate * BigInt(Math.round(CHAIN.gasLimitMultiplier * 100))) / 100n,
    maxFeePerGas: parseGwei(String(CHAIN.maxFeePerGasGwei)),
    maxPriorityFeePerGas: parseGwei(String(CHAIN.maxPriorityFeePerGasGwei)),
  });

  const [row] = await db()
    .insert(chainTxs)
    .values({
      lane: input.lane ?? "operator",
      purpose: input.purpose,
      refId: input.refId,
      signer: signer.address.toLowerCase(),
      nonce,
      rawTx,
      txHash: keccak256(rawTx),
      status: "signed",
    })
    .returning();
  return row;
}

/**
 * Any other server-signed transaction (the naira feed's `updateAnswer`, reward payouts): one signer lock, stored
 * before broadcast, rebroadcast after a crash, and never sent twice for the same `purpose` + `refId`.
 */
export async function sendOperatorTx(input: {
  purpose: string;
  refId: string;
  to: Address;
  data: Hex;
  value?: bigint;
  /**
   * `feed` signs with FEED_KEY when set and `rewards` with REWARDS_KEY: each its own nonce and lock, apart from
   * release and refund.
   */
  lane?: Lane;
}): Promise<{ status: "confirmed" | "skipped"; txHash?: string }> {
  const escrow = escrowAddress();
  const lane = input.lane ?? "operator";
  const signer = account(lane);
  const signerAddress = signer.address.toLowerCase();

  return withSignerLock(signerAddress, async () => {
    await flushPending(signerAddress, escrow);
    const [existing] = await db()
      .select()
      .from(chainTxs)
      .where(and(eq(chainTxs.purpose, input.purpose), eq(chainTxs.refId, input.refId)))
      .limit(1);
    if (existing?.status === "confirmed") return { status: "skipped", txHash: existing.txHash };
    if (existing?.status === "reverted") {
      await db()
        .update(chainTxs)
        .set({ refId: `${input.refId}#${existing.nonce}` })
        .where(eq(chainTxs.id, existing.id));
    }
    const row = await signAndStore({
      signer,
      lane,
      purpose: input.purpose,
      refId: input.refId,
      to: input.to,
      data: input.data,
      value: input.value,
    });
    const status = await settle(row, escrow);
    if (status === "reverted") throw new Error(`${input.purpose} ${input.refId} reverted (tx ${row.txHash})`);
    return { status: "confirmed", txHash: row.txHash };
  });
}

/** Operator transactions waiting on a receipt (for the ops console and the health check). */
export async function unsettledOperatorTxs(): Promise<number> {
  const [row] = await db()
    .select({ n: sql<number>`count(*)::int` })
    .from(chainTxs)
    .where(inArray(chainTxs.status, ["signed", "broadcast"]));
  return row?.n ?? 0;
}
