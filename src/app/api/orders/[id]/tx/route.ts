import { connection } from "next/server";
import { z } from "zod";

import { reportPayment } from "@/server/orders/report-payment";

/**
 * POST /api/orders/[id]/tx: the fast path. The client posts its payment's hash the moment the wallet returns it
 * (src/server/orders/report-payment.ts does the rest; the in-chat card's `bill_paid` uses the same).
 */

const params = z.object({ id: z.string().uuid() });
const body = z.object({ txHash: z.string().regex(/^0x[0-9a-fA-F]{64}$/) });

export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  await connection();
  const p = params.safeParse(await ctx.params);
  if (!p.success) return Response.json({ error: "not_found" }, { status: 404 });
  const b = body.safeParse(await request.json().catch(() => null));
  if (!b.success) return Response.json({ error: "bad_request" }, { status: 400 });
  const reported = await reportPayment(p.data.id, b.data.txHash);
  if (!reported.ok) return Response.json({ error: reported.error }, { status: reported.error === "not_found" ? 404 : 409 });
  return Response.json({ result: reported.result, order: reported.order }, { status: reported.result === "pending" ? 202 : 200 });
}
