import { connection } from "next/server";
import { z } from "zod";

import { sessionAddress } from "@/server/auth/session";
import { requoteDrop } from "@/server/drops";

import { dropFailure } from "@/server/drops/http";

/** POST /api/drops/[id]/quote: a fresh funding price for a drop not funded yet (the last one lived a minute). */
const body = z.object({ asset: z.enum(["QIE", "QUSDC"]) });

export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  await connection();
  const wallet = await sessionAddress();
  if (!wallet) return Response.json({ error: { code: "signed_out", message: "Sign in again" } }, { status: 401 });
  const b = body.safeParse(await request.json().catch(() => null));
  if (!b.success) return Response.json({ error: { code: "bad_request", message: "Fund with QIE or QUSDC" } }, { status: 400 });
  try {
    return Response.json({ quote: await requoteDrop((await ctx.params).id, wallet, b.data.asset) }, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    return dropFailure(error);
  }
}
