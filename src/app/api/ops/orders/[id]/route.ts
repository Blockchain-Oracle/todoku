import { connection } from "next/server";
import { z } from "zod";

import { requireOperator } from "@/server/auth/session";
import { OpsActionError, orderAction } from "@/server/ops/console";

/** POST /api/ops/orders/[id]: requery, refund, or mark delivered with evidence (operators only). */

const params = z.object({ id: z.string().uuid() });
const body = z.object({
  action: z.enum(["requery", "refund", "mark_delivered", "treasury_refunded"]),
  evidence: z.string().max(500).optional(),
});

export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  await connection();
  const auth = await requireOperator();
  if ("response" in auth) return auth.response;
  const p = params.safeParse(await ctx.params);
  const b = body.safeParse(await request.json().catch(() => null));
  if (!p.success || !b.success) return Response.json({ error: { code: "bad_request" } }, { status: 400 });
  try {
    await orderAction(p.data.id, b.data.action, auth.address, b.data.evidence);
    return Response.json({ ok: true });
  } catch (error) {
    if (error instanceof OpsActionError) {
      return Response.json({ error: { code: "refused", message: error.message } }, { status: 409 });
    }
    console.error("[ops] order action", error);
    return Response.json({ error: { code: "unexpected", message: "Something went wrong" } }, { status: 500 });
  }
}
