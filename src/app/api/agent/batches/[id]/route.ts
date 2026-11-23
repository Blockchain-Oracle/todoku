import { connection } from "next/server";
import { z } from "zod";

import { batchSales } from "@/server/agents";
import { sessionAddress } from "@/server/auth/session";

/** GET /api/agent/batches/[id]: a bulk sale, every line with its own status (polled until all are final). */

const id = z.string().uuid();

export async function GET(_request: Request, ctx: { params: Promise<{ id: string }> }) {
  await connection();
  const headers = { "cache-control": "no-store, private" };
  const parsed = id.safeParse((await ctx.params).id);
  if (!parsed.success) return Response.json({ error: "not_found" }, { status: 404, headers });
  const wallet = await sessionAddress();
  if (!wallet) return Response.json({ error: "signed_out" }, { status: 401, headers });
  const lines = await batchSales(wallet, parsed.data);
  if (!lines) return Response.json({ error: "not_found" }, { status: 404, headers });
  return Response.json({ batchId: parsed.data, lines }, { headers });
}
