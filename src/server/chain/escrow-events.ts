import { and, asc, eq, isNull, sql } from "drizzle-orm";
import { type Hex, type Log, parseEventLogs } from "viem";

import { db } from "@/server/db/client";
import { chainEvents, orders, refunds } from "@/server/db/schema";
import { enqueueRewardsPayout, enqueueVend } from "@/server/jobs/queues";
import { type OrderStatus, canTransition } from "@/server/orders/machine";
import { type OrderPatch, type Tx, transitionOrder } from "@/server/orders/transition";
import { onPotFunded, onPotOrderCreated, onPotReclaimed, voidClaimOfOrder } from "@/server/drops";

import { todokuEscrowAbi as escrowAbi } from "@/lib/abi/escrow";
import { publicClient } from "./client";

/**
 * Escrow events → order states. Three paths feed the same idempotent handler:
 *   1. the indexer (getLogs over block windows),
 *   2. the client's fast path (POST the pay tx hash; the API reads its receipt),
 *   3. the operator lane (the receipt of its own release / refund).
 * Events are stored once (primary key tx hash + log index) and processed once (processed_at), so a payment seen
 * by two paths moves the order exactly once.
 */

const ASSETS = ["QUSDC", "QIE"] as const;

export interface DecodedEvent {
  txHash: Hex;
  logIndex: number;
  blockNumber: bigint;
  blockHash: Hex;
  address: string;
  eventName: string;
  args: Record<string, unknown>;
}

/** JSON-safe args: bigints become decimal strings. */
function jsonArgs(args: unknown): Record<string, unknown> {
  return JSON.parse(JSON.stringify(args ?? {}, (_, v) => (typeof v === "bigint" ? v.toString() : v)));
}

/** Decodes raw logs from the escrow address; logs that are not escrow events are dropped. */
export function decodeEscrowLogs(logs: readonly Log[], escrow: string): DecodedEvent[] {
  const ours = logs.filter((log) => log.address.toLowerCase() === escrow.toLowerCase());
  return parseEventLogs({ abi: escrowAbi, logs: ours, strict: false })
    .filter((log) => log.eventName && log.transactionHash && log.blockHash && log.logIndex !== null)
    .map((log) => ({
      txHash: log.transactionHash as Hex,
      logIndex: Number(log.logIndex),
      blockNumber: BigInt(log.blockNumber ?? 0n),
      blockHash: log.blockHash as Hex,
      address: log.address.toLowerCase(),
      eventName: log.eventName as string,
      args: jsonArgs(log.args),
    }));
}

export async function storeEvents(events: readonly DecodedEvent[], tx?: Tx): Promise<number> {
  if (events.length === 0) return 0;
  const target = tx ?? db();
  const inserted = await target
    .insert(chainEvents)
    .values(
      events.map((e) => ({
        txHash: e.txHash,
        logIndex: e.logIndex,
        blockNumber: e.blockNumber,
        blockHash: e.blockHash,
        address: e.address,
        eventName: e.eventName,
        args: e.args,
      })),
    )
    .onConflictDoNothing()
    .returning({ txHash: chainEvents.txHash });
  return inserted.length;
}

type StoredEvent = typeof chainEvents.$inferSelect;
type AfterCommit = () => Promise<unknown>;

const blockTimes = new Map<bigint, Date>();

async function blockTime(blockNumber: bigint): Promise<Date> {
  const cached = blockTimes.get(blockNumber);
  if (cached) return cached;
  const block = await publicClient().getBlock({ blockNumber });
  const at = new Date(Number(block.timestamp) * 1000);
  if (blockTimes.size > 1_000) blockTimes.clear();
  blockTimes.set(blockNumber, at);
  return at;
}

async function findOrder(tx: Tx, escrow: string, chainOrderId: string) {
  const [order] = await tx
    .select()
    .from(orders)
    .where(and(eq(orders.escrowAddress, escrow), eq(orders.chainOrderId, chainOrderId.toLowerCase())))
    .limit(1);
  return order ?? null;
}

/**
 * Moves an order through several states in a row (each one a legal transition), used when the chain settled an
 * order differently from what the provider said last. Returns false if the order was not where the walk starts.
 */
async function walk(
  tx: Tx,
  orderId: string,
  path: OrderStatus[],
  actor: string,
  detail: Record<string, unknown>,
  patch: OrderPatch,
): Promise<boolean> {
  for (const [i, to] of path.entries()) {
    const [current] = await tx.select({ status: orders.status }).from(orders).where(eq(orders.id, orderId)).limit(1);
    if (!current || !canTransition(current.status as OrderStatus, to)) return false;
    const moved = await transitionOrder(
      { orderId, from: [current.status as OrderStatus], to, actor, detail, patch: i === path.length - 1 ? patch : undefined },
      tx,
    );
    if (!moved) return false;
  }
  return true;
}

async function handle(tx: Tx, event: StoredEvent, after: AfterCommit[]): Promise<void> {
  const args = event.args as Record<string, string>;
  const actor = "chain";
  const detail = { txHash: event.txHash, block: event.blockNumber.toString() };

  switch (event.eventName) {
    case "OrderPaid": {
      const order = await findOrder(tx, event.address, args.orderId);
      if (!order) {
        console.warn(`[escrow] OrderPaid for an unknown order ${args.orderId} (tx ${event.txHash})`);
        return;
      }
      if (order.payer !== args.payer.toLowerCase() || order.amountQusdc !== BigInt(args.amount)) {
        // The escrow only accepts quotes we signed, so this means a bug or a key leak: never deliver it.
        console.error(`[escrow] OrderPaid does not match order ${order.id}; holding for review`, args);
        return;
      }
      const moved = await transitionOrder(
        {
          orderId: order.id,
          from: ["quoted", "awaiting_payment", "expired"],
          to: "held",
          actor,
          detail,
          patch: {
            paidAt: await blockTime(event.blockNumber),
            payTxHash: event.txHash,
            asset: ASSETS[Number(args.asset)] ?? order.asset,
          },
        },
        tx,
      );
      if (moved) after.push(() => enqueueVend(order.id));
      return;
    }

    case "PaymentReceived": {
      // One payment can cover several orders (agent bulk): split the QIE spent across them by amount.
      const paid = await tx.select().from(orders).where(eq(orders.payTxHash, event.txHash));
      const qieSpent = BigInt(args.qieSpent ?? "0");
      if (paid.length === 0 || qieSpent === 0n) return;
      const total = paid.reduce((sum, o) => sum + o.amountQusdc, 0n);
      let allocated = 0n;
      for (const [i, o] of paid.entries()) {
        const share = i === paid.length - 1 ? qieSpent - allocated : (qieSpent * o.amountQusdc) / total;
        allocated += share;
        await tx.update(orders).set({ qieSpentWei: share.toString() }).where(eq(orders.id, o.id));
      }
      return;
    }

    case "OrderReleased": {
      const order = await findOrder(tx, event.address, args.orderId);
      if (!order) return;
      const settled = { settledTxHash: event.txHash, settledAt: await blockTime(event.blockNumber) };
      if (order.status === "failed") {
        // The provider reported a failure or reversal after the release was already on its way. The chain is the
        // truth for the money (released), so record that, then mark it reversed: ops refunds it from the treasury.
        await walk(tx, order.id, ["delivered", "released", "reversed"], actor, detail, settled);
        console.error(`[escrow] order ${order.id} released on chain after the provider failed it: refund from the treasury`);
        return;
      }
      const released = await transitionOrder(
        { orderId: order.id, from: ["delivered"], to: "released", actor, detail, patch: settled },
        tx,
      );
      // Cashback and referral are earned once the money is released, never before (C12, C21). The payout job works
      // them out and sends them, outside the operator's signing lock.
      if (released) after.push(() => enqueueRewardsPayout());
      return;
    }

    case "OrderRefunded":
    case "OrderRefundedToPot": {
      const order = await findOrder(tx, event.address, args.orderId);
      if (!order) return;
      const settled = { settledTxHash: event.txHash, settledAt: await blockTime(event.blockNumber) };
      const refundDetail = { ...detail, reason: Number(args.reason) };
      let moved: boolean;
      if (order.status === "delivered") {
        // A late "delivered" arrived while the refund was already on its way: the payer has their money back
        // and the item. Record both; the loss shows in the ops console.
        moved = await walk(tx, order.id, ["failed", "refunded", "delivered_after_refund"], actor, refundDetail, settled);
        console.error(`[escrow] order ${order.id} refunded on chain after delivery: loss ${order.amountLocal} ${order.currency}`);
      } else {
        moved = Boolean(
          await transitionOrder(
            { orderId: order.id, from: ["failed"], to: "refunded", actor, detail: refundDetail, patch: settled },
            tx,
          ),
        );
      }
      if (moved) {
        // A drop claim that failed stops counting: the money is back in the pot (or with the funder after the end).
        // One that arrived after its refund was still delivered, so it keeps its slot.
        if (order.dropId && order.status !== "delivered") await voidClaimOfOrder(tx, order.id);
        await tx
          .insert(refunds)
          .values({
            orderId: order.id,
            kind: event.eventName === "OrderRefundedToPot" ? "pot" : "auto",
            reason: order.failureReason,
            txHash: event.txHash,
          })
          .onConflictDoNothing();
      }
      return;
    }

    case "OrderReclaimed": {
      const order = await findOrder(tx, event.address, args.orderId);
      if (!order) return;
      const settled = { settledTxHash: event.txHash, settledAt: await blockTime(event.blockNumber) };
      let moved: boolean;
      if (order.status === "delivered") {
        // Delivered, but the release never landed before the payer's window opened (for example while paused).
        moved = await walk(tx, order.id, ["failed", "reclaimed", "delivered_after_refund"], actor, detail, settled);
        console.error(`[escrow] order ${order.id} reclaimed after delivery: loss ${order.amountLocal} ${order.currency}`);
      } else {
        moved = Boolean(
          await transitionOrder(
            {
              orderId: order.id,
              from: ["held", "delivering", "needs_review", "failed"],
              to: "reclaimed",
              actor,
              detail,
              patch: settled,
            },
            tx,
          ),
        );
      }
      if (moved) {
        await tx
          .insert(refunds)
          .values({ orderId: order.id, kind: "reclaim", reason: "payer_reclaimed", txHash: event.txHash })
          .onConflictDoNothing();
      }
      return;
    }

    // ── Drops (C13) ──
    case "PotFunded":
      await onPotFunded(tx, event, args as unknown as Parameters<typeof onPotFunded>[2], await blockTime(event.blockNumber));
      return;
    case "PotOrderCreated":
      await onPotOrderCreated(tx, event, args as unknown as Parameters<typeof onPotOrderCreated>[2], await blockTime(event.blockNumber), after);
      return;
    case "PotReclaimed":
      await onPotReclaimed(tx, event, args as unknown as Parameters<typeof onPotReclaimed>[2]);
      return;

    default:
      // Admin events (pause, limits, roles) are stored for the record and the ops console.
      return;
  }
}

/** Processes stored-but-unprocessed events in chain order. Safe to run from several places at once. */
export async function processPendingEvents(limit = 200): Promise<number> {
  const pending = await db()
    .select()
    .from(chainEvents)
    .where(isNull(chainEvents.processedAt))
    .orderBy(asc(chainEvents.blockNumber), asc(chainEvents.logIndex))
    .limit(limit);

  let processed = 0;
  for (const event of pending) {
    const after: AfterCommit[] = [];
    const done = await db()
      .transaction(async (tx) => {
        // Claim the row: a concurrent processor skips it instead of handling it twice.
        const [claimed] = await tx
          .select({ txHash: chainEvents.txHash })
          .from(chainEvents)
          .where(
            and(
              eq(chainEvents.txHash, event.txHash),
              eq(chainEvents.logIndex, event.logIndex),
              isNull(chainEvents.processedAt),
            ),
          )
          .for("update", { skipLocked: true });
        if (!claimed) return false;
        await handle(tx, event, after);
        await tx
          .update(chainEvents)
          .set({ processedAt: sql`now()` })
          .where(and(eq(chainEvents.txHash, event.txHash), eq(chainEvents.logIndex, event.logIndex)));
        return true;
      })
      .catch((error) => {
        // One bad event must not block every order behind it: leave it unprocessed (retried next tick) and alert.
        console.error(`[escrow] ${event.eventName} ${event.txHash}#${event.logIndex} failed; will retry`, error);
        return false;
      });
    if (!done) continue;
    processed++;
    for (const run of after) {
      // A failed send is caught by the sweep (orders.sweep), so it never blocks the indexer.
      await run().catch((error) => console.error("[escrow] follow-up job failed to send", error));
    }
  }
  return processed;
}

/** Fast path: read one transaction's receipt and apply its escrow events now. */
export async function ingestTransaction(txHash: Hex, escrow: string): Promise<"applied" | "pending" | "reverted"> {
  const receipt = await publicClient()
    .getTransactionReceipt({ hash: txHash })
    .catch(() => null);
  if (!receipt) return "pending";
  if (receipt.status !== "success") return "reverted";
  await storeEvents(decodeEscrowLogs(receipt.logs, escrow));
  await processPendingEvents();
  return "applied";
}
