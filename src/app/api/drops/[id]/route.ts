import { connection } from "next/server";

import { sessionAddress } from "@/server/auth/session";
import { dropDetail, dropPublic } from "@/server/drops";

/**
 * GET /api/drops/[id]: the drop as anyone sees it (title, what each claim gets, how many are left, the end), and,
 * for its signed-in funder, every claim (masked) with what was spent and what came back.
 */
export async function GET(_request: Request, ctx: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await ctx.params;
  const drop = await dropPublic(id);
  if (!drop) return Response.json({ error: "not_found" }, { status: 404 });
  const wallet = await sessionAddress();
  const detail = wallet && wallet.toLowerCase() === drop.funder ? await dropDetail(id, wallet) : null;
  return Response.json({ drop, detail }, { headers: { "cache-control": "no-store, private" } });
}
