import "server-only";

import { and, eq, inArray, lt, sql } from "drizzle-orm";
import { createWalletClient, type Hash, http, keccak256 } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { arbitrum, avalanche, base, bsc, mainnet, optimism, polygon } from "viem/chains";

import { serverEnv } from "@/config/env";
import { RPC_URLS } from "@/config/evm";
import { QIE_CHAIN_ID, qieMainnet } from "@/config/qie";
import { db, pool } from "@/server/db/client";
import { chainTxs } from "@/server/db/schema";

import { publicClient } from "./clients";

/**
 * The fee-cover wallet's signer (Todoku's operator.ts pattern, made chain-scoped: critique #6). One key, one ledger:
 * every transaction is signed under a Postgres advisory lock keyed by (chain, signer), written to chain_txs before it
 * is broadcast, and rebroadcast after a crash. A (chain, purpose, ref) pair is sent at most once.
 */

const CHAINS = { 1: mainnet, 56: bsc, 8453: base, 42161: arbitrum, 10: optimism, 137: polygon, 43114: avalanche, [QIE_CHAIN_ID]: qieMainnet } as const;
/**
 * Never pay more than this per gas unit when covering a fee (gwei): a few times each chain's usual price on
 * 2026-11-29 (Ethereum 0.04, BNB 0.05, Base 0.006, Arbitrum 0.02, Optimism 0.001, Polygon 281, Avalanche 7.5, QIE 1.1).
 */
const MAX_FEE_GWEI: Record<number, bigint> = { 1: 5n, 56: 3n, 8453: 1n, 42161: 1n, 10: 1n, 137: 1_500n, 43114: 60n, [QIE_CHAIN_ID]: 3n };

/** A plain transfer's gas: 21,000 on most chains, more on Arbitrum (its units include the L1 data). */
export async function transferGas(chainId: number, from: `0x${string}`, to: `0x${string}`, value: bigint): Promise<bigint> {
  const estimate = await publicClient(chainId).estimateGas({ account: from, to, value }).catch(() => 21_000n);
  return estimate < 21_000n ? 21_000n : (estimate * 12n) / 10n;
}

export function dripAccount() {
  const key = serverEnv().DRIP_KEY;
  if (!key) throw new Error("DRIP_KEY is not set");
  return privateKeyToAccount(key as `0x${string}`);
}

function lockKey(chainId: number, signer: string): string {
  return `${chainId}:${signer.toLowerCase()}`;
}

export async function sendNative(input: { chainId: number; to: `0x${string}`; value: bigint; purpose: string; ref: string }): Promise<Hash> {
  const account = dripAccount();
  const chain = CHAINS[input.chainId as keyof typeof CHAINS];
  if (!chain) throw new Error(`No signer chain ${input.chainId}`);
  const client = publicClient(input.chainId);
  const wallet = createWalletClient({ account, chain, transport: http(RPC_URLS[input.chainId][0]) });
  const conn = await pool().connect();
  try {
    await conn.query("select pg_advisory_lock(hashtext($1))", [lockKey(input.chainId, account.address)]);
    const [existing] = await db()
      .select()
      .from(chainTxs)
      .where(and(eq(chainTxs.chainId, input.chainId), eq(chainTxs.purpose, input.purpose), eq(chainTxs.ref, input.ref)))
      .limit(1);
    if (existing) return existing.hash as Hash;
    const [{ next }] = await db()
      .select({ next: sql<number>`coalesce(max(${chainTxs.nonce}) + 1, 0)` })
      .from(chainTxs)
      .where(and(eq(chainTxs.chainId, input.chainId), eq(chainTxs.signer, account.address.toLowerCase())));
    const chainNonce = await client.getTransactionCount({ address: account.address, blockTag: "pending" });
    const nonce = Math.max(Number(next), chainNonce);
    const fees = await client.estimateFeesPerGas();
    const cap = (MAX_FEE_GWEI[input.chainId] ?? 3n) * 1_000_000_000n;
    const maxFeePerGas = fees.maxFeePerGas * 12n / 10n > cap ? cap : (fees.maxFeePerGas * 12n) / 10n;
    const maxPriorityFeePerGas = fees.maxPriorityFeePerGas > maxFeePerGas ? maxFeePerGas : fees.maxPriorityFeePerGas;
    const gas = await transferGas(input.chainId, account.address, input.to, input.value);
    const serialized = await wallet.signTransaction({ to: input.to, value: input.value, gas, nonce, maxFeePerGas, maxPriorityFeePerGas, chain });
    const hash = keccak256(serialized);
    await db().insert(chainTxs).values({ chainId: input.chainId, signer: account.address.toLowerCase(), nonce, purpose: input.purpose, ref: input.ref, rawTx: serialized, hash });
    await client.sendRawTransaction({ serializedTransaction: serialized });
    await db().update(chainTxs).set({ status: "sent", updatedAt: new Date() }).where(eq(chainTxs.hash, hash));
    return hash;
  } finally {
    await conn.query("select pg_advisory_unlock(hashtext($1))", [lockKey(input.chainId, account.address)]).catch(() => undefined);
    conn.release();
  }
}

/** Marks mined transactions and rebroadcasts any signed or sent one the chain hasn't seen for a minute. */
export async function flushLedger(): Promise<void> {
  const rows = await db()
    .select()
    .from(chainTxs)
    .where(and(inArray(chainTxs.status, ["signed", "sent"]), lt(chainTxs.updatedAt, new Date(Date.now() - 60_000))))
    .limit(50);
  for (const row of rows) {
    const client = publicClient(row.chainId);
    const receipt = await client.getTransactionReceipt({ hash: row.hash as Hash }).catch(() => null);
    if (receipt) {
      await db().update(chainTxs).set({ status: receipt.status === "success" ? "mined" : "reverted", updatedAt: new Date() }).where(eq(chainTxs.id, row.id));
      continue;
    }
    await client.sendRawTransaction({ serializedTransaction: row.rawTx as `0x${string}` }).catch((error: unknown) => {
      const message = error instanceof Error ? error.message : String(error);
      if (!/already known|nonce too low|known transaction/i.test(message)) console.warn(`[ledger] rebroadcast ${row.hash}`, message);
    });
    await db().update(chainTxs).set({ updatedAt: new Date() }).where(eq(chainTxs.id, row.id));
  }
}
