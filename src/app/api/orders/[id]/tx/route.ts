import { and, eq } from "drizzle-orm";
import { connection } from "next/server";
import type { Hex } from "viem";
import { z } from "zod";

import { ingestTransaction } from "@/server/chain/escrow-events";
import { db } from "@/server/db/client";
import { orders, payInboxes, trials } from "@/server/db/schema";
import { orderById, transitionOrder } from "@/server/orders/transition";
import { orderView } from "@/server/orders/view";

/**
 * POST /api/orders/[id]/tx: the fast path. The client posts its payment's hash the moment the wallet returns it;
 * we mark the order as awaiting payment and, once the receipt exists, apply its escrow events right away instead
 * of waiting for the indexer's next tick. The indexer still sees the same events later; they apply only once.
 * The hash is never trusted on its own: only events read from the chain move money states.
 */

const params = z.object({ id: z.string().uuid() });
const body = z.object({ txHash: z.string().regex(/^0x[0-9a-fA-F]{64}$/) });

export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  await connection();
  const p = params.safeParse(await ctx.params);
  if (!p.success) return Response.json({ error: "not_found" }, { status: 404 });
  const b = body.safeParse(await request.json().catch(() => null));
  if (!b.success) return Response.json({ error: "bad_request" }, { status: 400 });

  const order = await orderById(p.data.id);
  if (!order) return Response.json({ error: "not_found" }, { status: 404 });
  // A drop claim is paid from its pot by the operator, never by a hash someone posts here.
  if (order.surface === "drop") return Response.json({ error: "not_payable" }, { status: 409 });
  // Same for a bill paid through its own address (the inbox) or a free first bill: only chain events move those.
  const [inbox] = await db().select({ id: payInboxes.orderId }).from(payInboxes).where(eq(payInboxes.orderId, order.id)).limit(1);
  const [trial] = inbox ? [] : await db().select({ id: trials.orderId }).from(trials).where(eq(trials.orderId, order.id)).limit(1);
  if (inbox || trial) return Response.json({ error: "not_payable" }, { status: 409 });

  const txHash = b.data.txHash.toLowerCase() as Hex;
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
  return Response.json({ result, order: await orderView(latest) }, { status: result === "pending" ? 202 : 200 });
}
