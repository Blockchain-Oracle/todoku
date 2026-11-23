import { connection } from "next/server";

import { storefront } from "@/server/agents";

/** GET /api/shops/[handle]: a shop's public storefront (C10): name, area, badges, what it sells, its delivery record. */
export async function GET(_request: Request, ctx: { params: Promise<{ handle: string }> }) {
  await connection();
  const shop = await storefront((await ctx.params).handle);
  if (!shop) return Response.json({ error: "not_found" }, { status: 404 });
  return Response.json(shop, { headers: { "cache-control": "public, max-age=60" } });
}
