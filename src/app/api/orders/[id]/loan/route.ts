import { connection } from "next/server";
import type { Hex } from "viem";
import { z } from "zod";

import { attachLoan } from "@/server/lend/attach";
import { clientIp, rateLimit } from "@/server/rate-limit";

/**
 * POST /api/orders/[id]/loan: the QIELend borrow that funded this payment (C11), posted by the browser as the
 * payment goes out. Recorded only once the chain shows it was the payer's own borrow; then the receipt says
 * "Paid with a QIE-backed loan".
 */

const params = z.object({ id: z.string().uuid() });
const body = z.object({ txHash: z.string().regex(/^0x[0-9a-fA-F]{64}$/) });

export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  await connection();
  const limit = rateLimit(`order-loan:${clientIp(request)}`, 20, 60_000);
  if (!limit.ok) return Response.json({ error: "slow_down" }, { status: 429 });
  const p = params.safeParse(await ctx.params);
  if (!p.success) return Response.json({ error: "not_found" }, { status: 404 });
  const b = body.safeParse(await request.json().catch(() => null));
  if (!b.success) return Response.json({ error: "bad_request" }, { status: 400 });

  const result = await attachLoan(p.data.id, b.data.txHash as Hex);
  if (!result.ok) return Response.json({ error: result.code }, { status: result.status });
  return Response.json({ loanAmountQusdc: result.amountQusdc.toString() });
}
