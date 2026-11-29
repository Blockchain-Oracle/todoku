import { and, eq } from "drizzle-orm";
import type { Hex } from "viem";

import { ingestTransaction } from "@/server/chain/escrow-events";
import { db } from "@/server/db/client";
import { orders, payInboxes, trials } from "@/server/db/schema";
import { orderById, transitionOrder } from "@/server/orders/transition";
import { type OrderView, orderView } from "@/server/orders/view";

/**
 * The fast path after a wallet pays (the pay page and the in-chat card): the wallet hands back its transaction's hash,
 * the order is marked as awaiting payment, and once the receipt exists its escrow events apply right away instead of at
 * the indexer's next tick. The hash is never trusted on its own: only events read from the chain move money states.
 */

export type ReportResult =
  | { ok: true; result: Awaited<ReturnType<typeof ingestTransaction>>; order: OrderView }
  | { ok: false; error: "not_found" | "not_payable" };

export async function reportPayment(orderId: string, hash: string): Promise<ReportResult> {
  const order = await orderById(orderId);
  if (!order) return { ok: false, error: "not_found" };
  // A drop claim is paid from its pot by the operator, never by a hash someone posts.
  if (order.surface === "drop") return { ok: false, error: "not_payable" };
  // Same for a bill paid through its own address (the inbox) or a free first bill: only chain events move those.
  const [inbox] = await db().select({ id: payInboxes.orderId }).from(payInboxes).where(eq(payInboxes.orderId, order.id)).limit(1);
  const [trial] = inbox ? [] : await db().select({ id: trials.orderId }).from(trials).where(eq(trials.orderId, order.id)).limit(1);
  if (inbox || trial) return { ok: false, error: "not_payable" };
  const txHash = hash.toLowerCase() as Hex;
  // A bulk sale is one payment for every line of the batch: they all wait for it together.
  const batch = order.batchId
    ? await db()
        .select({ id: orders.id, status: orders.status })
        .from(orders)
        .where(and(eq(orders.batchId, order.batchId), eq(orders.payer, order.payer)))
    : [{ id: order.id, status: order.status }];
  for (const line of batch) {
    if (line.status !== "quoted") continue;
    await transitionOrder({ orderId: line.id, from: ["quoted"], to: "awaiting_payment", actor: "client", detail: { txHash } });
  }
  let result: Awaited<ReturnType<typeof ingestTransaction>> = "pending";
  if (["quoted", "awaiting_payment", "expired"].includes(order.status)) {
    result = await ingestTransaction(txHash, order.escrowAddress).catch(() => "pending" as const);
  }
  const latest = (await orderById(order.id)) ?? order;
  return { ok: true, result, order: await orderView(latest) };
}
