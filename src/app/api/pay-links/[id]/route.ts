import { connection } from "next/server";

import { payLinkView } from "@/server/pay-links";

/** GET /api/pay-links/[id] (C16): the bill, the asker's note, and whether (and by whom) it has been paid. */
export async function GET(_request: Request, ctx: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await ctx.params;
  if (!/^[A-Za-z0-9_-]{8,32}$/.test(id)) return Response.json({ error: "not_found" }, { status: 404 });
  const view = await payLinkView(id);
  if (!view) return Response.json({ error: "not_found" }, { status: 404 });
  return Response.json(view, { headers: { "cache-control": "no-store" } });
}
