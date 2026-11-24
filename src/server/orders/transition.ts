import { and, eq, inArray } from "drizzle-orm";

import { type Database, db } from "@/server/db/client";
import { orderEvents, orders } from "@/server/db/schema";

import { afterTransition } from "./after-transition";
import { type OrderStatus, assertTransition } from "./machine";

/**
 * The only way an order changes state: `UPDATE … WHERE id = $id AND status IN ($from)`, plus an order_events row,
 * in one transaction. Two processes racing to move the same order cannot both win; the loser gets `null` and moves on.
 * The database trigger re-checks the transition table, so even a bug here cannot write an illegal state.
 */

export type OrderRow = typeof orders.$inferSelect;
export type OrderPatch = Partial<Omit<OrderRow, "id" | "status" | "chainOrderId" | "escrowAddress" | "payer" | "amountQusdc">>;

type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];

export interface TransitionInput {
  orderId: string;
  from: readonly OrderStatus[];
  to: OrderStatus;
  actor: string;
  detail?: Record<string, unknown>;
  patch?: OrderPatch;
}

export async function transitionOrder(input: TransitionInput, tx?: Tx): Promise<OrderRow | null> {
  for (const from of input.from) assertTransition(from, input.to);

  const run = async (t: Tx): Promise<OrderRow | null> => {
    const [current] = await t
      .select({ status: orders.status })
      .from(orders)
      .where(eq(orders.id, input.orderId))
      .for("update");
    if (!current || !(input.from as readonly string[]).includes(current.status)) return null;

    const [updated] = await t
      .update(orders)
      .set({ ...input.patch, status: input.to })
      .where(and(eq(orders.id, input.orderId), inArray(orders.status, [...input.from])))
      .returning();
    if (!updated) return null;

    await t.insert(orderEvents).values({
      orderId: input.orderId,
      fromStatus: current.status,
      toStatus: input.to,
      actor: input.actor,
      detail: input.detail ?? null,
    });
    return updated;
  };

  const updated = await (tx ? run(tx) : db().transaction(run));
  if (updated) void afterTransition(updated);
  return updated;
}

export async function orderById(orderId: string): Promise<OrderRow | null> {
  const [row] = await db().select().from(orders).where(eq(orders.id, orderId)).limit(1);
  return row ?? null;
}

/** The order behind a public receipt link (`/r/<slug>`); the slug is random and separate from the order id. */
export async function orderByReceiptSlug(slug: string): Promise<OrderRow | null> {
  const [row] = await db().select().from(orders).where(eq(orders.receiptSlug, slug)).limit(1);
  return row ?? null;
}

export type { Tx };
