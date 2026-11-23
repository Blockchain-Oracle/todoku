import { connection } from "next/server";
import type { Hex } from "viem";
import { z } from "zod";

import { ingestTransaction } from "@/server/chain/escrow-events";
import { dropById, dropPublic } from "@/server/drops";

/**
 * POST /api/drops/[id]/tx: the funding fast path. The browser posts the funding transaction's hash; once its receipt
 * exists, its PotFunded event opens the drop right away. Only events read from the chain change anything.
 */
const body = z.object({ txHash: z.string().regex(/^0x[0-9a-fA-F]{64}$/) });

export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  await connection();
  const b = body.safeParse(await request.json().catch(() => null));
  if (!b.success) return Response.json({ error: "bad_request" }, { status: 400 });
  const drop = await dropById((await ctx.params).id);
  if (!drop) return Response.json({ error: "not_found" }, { status: 404 });
  const result = await ingestTransaction(b.data.txHash.toLowerCase() as Hex, drop.escrowAddress).catch(() => "pending" as const);
  return Response.json({ result, drop: await dropPublic(drop.id) }, { status: result === "pending" ? 202 : 200 });
}
