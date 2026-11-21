import { connection } from "next/server";
import { z } from "zod";

import { getSession, isOperator } from "@/server/auth/session";
import { TICKET_LIMITS, TicketError, replyToTicket } from "@/server/support/tickets";

/** POST /api/tickets/[id]/messages: a reply from the payer, or from an operator (who may close the ticket). */

const params = z.object({ id: z.string().uuid() });
const body = z.object({
  message: z.string().min(1).max(TICKET_LIMITS.messageMax),
  close: z.boolean().optional(),
  asOperator: z.boolean().optional(),
});
const STATUS = { not_found: 404, forbidden: 403, already_open: 409, bad_request: 400 } as const;

export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  await connection();
  const p = params.safeParse(await ctx.params);
  if (!p.success) return Response.json({ error: { code: "not_found" } }, { status: 404 });
  const b = body.safeParse(await request.json().catch(() => null));
  if (!b.success) return Response.json({ error: { code: "bad_request", message: "Write a message" } }, { status: 400 });
  const session = await getSession();
  if (!session.address) return Response.json({ error: { code: "signed_out" } }, { status: 401 });
  try {
    await replyToTicket({
      ticketId: p.data.id,
      wallet: session.address,
      operator: isOperator(session.address),
      body: b.data.message,
      close: b.data.close,
      asOperator: b.data.asOperator,
    });
    return Response.json({ ok: true });
  } catch (error) {
    if (error instanceof TicketError) {
      return Response.json({ error: { code: error.code, message: error.message } }, { status: STATUS[error.code] });
    }
    console.error("[tickets] reply", error);
    return Response.json({ error: { code: "unexpected", message: "Something went wrong" } }, { status: 500 });
  }
}
