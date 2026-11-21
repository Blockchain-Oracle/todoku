import { connection } from "next/server";
import { z } from "zod";

import { orderById } from "@/server/orders/transition";
import { orderView } from "@/server/orders/view";

/** GET /api/orders/[id]: the order page's status poll (every 2 s until a terminal state). */

const id = z.string().uuid();

export async function GET(_request: Request, ctx: { params: Promise<{ id: string }> }) {
  await connection();
  const parsed = id.safeParse((await ctx.params).id);
  if (!parsed.success) return Response.json({ error: "not_found" }, { status: 404 });

  const order = await orderById(parsed.data);
  if (!order) return Response.json({ error: "not_found" }, { status: 404 });

  return Response.json(await orderView(order), { headers: { "cache-control": "no-store" } });
}
