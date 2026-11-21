import { connection } from "next/server";
import { z } from "zod";

import { getSession, isOperator } from "@/server/auth/session";
import { TICKET_LIMITS, TICKET_REASONS, TicketError, openTicket, ticketsForOrder } from "@/server/support/tickets";

/**
 * GET  /api/orders/[id]/tickets: the order's support thread (the wallet that paid, signed in, or an operator).
 * POST /api/orders/[id]/tickets: "Report a problem" with a reason and a message (the wallet that paid).
 */

const params = z.object({ id: z.string().uuid() });
const body = z.object({
  reason: z.enum(TICKET_REASONS),
  message: z.string().min(1).max(TICKET_LIMITS.messageMax),
});
const STATUS = { not_found: 404, forbidden: 403, already_open: 409, bad_request: 400 } as const;

function failure(error: unknown) {
  if (error instanceof TicketError) {
    return Response.json({ error: { code: error.code, message: error.message } }, { status: STATUS[error.code] });
  }
  console.error("[tickets]", error);
  return Response.json({ error: { code: "unexpected", message: "Something went wrong" } }, { status: 500 });
}

export async function GET(_request: Request, ctx: { params: Promise<{ id: string }> }) {
  await connection();
  const p = params.safeParse(await ctx.params);
  if (!p.success) return Response.json({ error: { code: "not_found" } }, { status: 404 });
  const session = await getSession();
  if (!session.address) return Response.json({ error: { code: "signed_out" } }, { status: 401 });
  try {
    const threads = await ticketsForOrder(p.data.id, session.address, isOperator(session.address));
    return Response.json({ tickets: threads }, { headers: { "cache-control": "private, no-store" } });
  } catch (error) {
    return failure(error);
  }
}

export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  await connection();
  const p = params.safeParse(await ctx.params);
  if (!p.success) return Response.json({ error: { code: "not_found" } }, { status: 404 });
  const b = body.safeParse(await request.json().catch(() => null));
  if (!b.success) return Response.json({ error: { code: "bad_request", message: "Pick a reason and write a message" } }, { status: 400 });
  const session = await getSession();
  if (!session.address) return Response.json({ error: { code: "signed_out" } }, { status: 401 });
  try {
    const ticket = await openTicket({ orderId: p.data.id, wallet: session.address, reason: b.data.reason, body: b.data.message });
    return Response.json({ ticket }, { status: 201 });
  } catch (error) {
    return failure(error);
  }
}
