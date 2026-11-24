import { and, asc, desc, eq, inArray } from "drizzle-orm";

import { db } from "@/server/db/client";
import { orders, ticketMessages, tickets } from "@/server/db/schema";
import { enqueueTelegramOps } from "@/server/jobs/queues";

/**
 * Support per order (C8): the payer reports a problem from the order page; operators answer from /ops; the
 * thread shows on the order page. Only the wallet that paid (signed in) or an operator can read or write it.
 */

export const TICKET_REASONS = ["not_received", "wrong_amount", "wrong_number", "other"] as const;
export type TicketReason = (typeof TICKET_REASONS)[number];

export const TICKET_LIMITS = {
  /** Longest message, in characters. */
  messageMax: 1_000,
  /** Open tickets one order may have at a time. */
  openPerOrder: 1,
} as const;

export interface TicketThread {
  id: string;
  orderId: string;
  reason: TicketReason;
  status: "open" | "answered" | "closed";
  createdAt: string;
  updatedAt: string;
  messages: { author: "user" | "ops"; body: string; at: string }[];
}

export class TicketError extends Error {
  constructor(
    readonly code: "not_found" | "forbidden" | "already_open" | "bad_request",
    message: string,
  ) {
    super(message);
  }
}

async function threads(where: ReturnType<typeof eq>): Promise<TicketThread[]> {
  const rows = await db().select().from(tickets).where(where).orderBy(desc(tickets.createdAt));
  if (rows.length === 0) return [];
  const messages = await db()
    .select()
    .from(ticketMessages)
    .where(
      inArray(
        ticketMessages.ticketId,
        rows.map((r) => r.id),
      ),
    )
    .orderBy(asc(ticketMessages.createdAt), asc(ticketMessages.id));
  return rows.map((r) => ({
    id: r.id,
    orderId: r.orderId,
    reason: r.reason as TicketReason,
    status: r.status as TicketThread["status"],
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
    messages: messages
      .filter((m) => m.ticketId === r.id)
      .map((m) => ({ author: m.author as "user" | "ops", body: m.body, at: m.createdAt.toISOString() })),
  }));
}

/** The order if `wallet` paid it; operators may read any order. */
async function orderFor(orderId: string, wallet: string, operator: boolean) {
  const [order] = await db().select().from(orders).where(eq(orders.id, orderId)).limit(1);
  if (!order) throw new TicketError("not_found", "Order not found");
  if (!operator && order.payer !== wallet.toLowerCase()) {
    throw new TicketError("forbidden", "Only the wallet that paid can see this");
  }
  return order;
}

export async function ticketsForOrder(orderId: string, wallet: string, operator: boolean): Promise<TicketThread[]> {
  await orderFor(orderId, wallet, operator);
  return threads(eq(tickets.orderId, orderId));
}

export async function openTicket(input: {
  orderId: string;
  wallet: string;
  reason: TicketReason;
  body: string;
}): Promise<TicketThread> {
  const body = input.body.trim();
  if (!body || body.length > TICKET_LIMITS.messageMax) throw new TicketError("bad_request", "Write a short message");
  const order = await orderFor(input.orderId, input.wallet, false);

  const thread = await db().transaction(async (tx) => {
    const open = await tx
      .select({ id: tickets.id })
      .from(tickets)
      .where(and(eq(tickets.orderId, order.id), inArray(tickets.status, ["open", "answered"])))
      .limit(TICKET_LIMITS.openPerOrder);
    if (open.length >= TICKET_LIMITS.openPerOrder) {
      throw new TicketError("already_open", "There’s already an open report for this order");
    }
    const [ticket] = await tx
      .insert(tickets)
      .values({ orderId: order.id, wallet: input.wallet.toLowerCase(), reason: input.reason })
      .returning();
    await tx
      .insert(ticketMessages)
      .values({ ticketId: ticket.id, author: "user", authorWallet: input.wallet.toLowerCase(), body });
    return {
      id: ticket.id,
      orderId: ticket.orderId,
      reason: input.reason,
      status: "open" as const,
      createdAt: ticket.createdAt.toISOString(),
      updatedAt: ticket.updatedAt.toISOString(),
      messages: [{ author: "user" as const, body, at: ticket.createdAt.toISOString() }],
    };
  });
  // Operators hear about it on Telegram (C15, D15); the ticket is saved either way.
  await enqueueTelegramOps({ kind: "ticket", ref: order.id, detail: input.reason }).catch(() => undefined);
  return thread;
}

/** Adds a message; an operator's reply marks the ticket answered, the payer's marks it open again. */
export async function replyToTicket(input: {
  ticketId: string;
  wallet: string;
  operator: boolean;
  body: string;
  close?: boolean;
  /** Replies sent from the operator console speak for Todoku, even if the operator also paid the order. */
  asOperator?: boolean;
}): Promise<void> {
  const body = input.body.trim();
  if (!body || body.length > TICKET_LIMITS.messageMax) throw new TicketError("bad_request", "Write a short message");
  const [ticket] = await db().select().from(tickets).where(eq(tickets.id, input.ticketId)).limit(1);
  if (!ticket) throw new TicketError("not_found", "Report not found");
  const isPayer = ticket.wallet === input.wallet.toLowerCase();
  if (!isPayer && !input.operator) throw new TicketError("forbidden", "Only the wallet that paid can reply");

  const author = input.operator && (input.asOperator || !isPayer) ? "ops" : "user";
  await db().transaction(async (tx) => {
    await tx
      .insert(ticketMessages)
      .values({ ticketId: ticket.id, author, authorWallet: input.wallet.toLowerCase(), body });
    await tx
      .update(tickets)
      .set({
        status: input.close && author === "ops" ? "closed" : author === "ops" ? "answered" : "open",
        updatedAt: new Date(),
      })
      .where(eq(tickets.id, ticket.id));
  });
}
