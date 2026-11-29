import { desc, eq } from "drizzle-orm";
import { connection } from "next/server";
import { z } from "zod";

import { sessionAddress } from "@/server/auth/session";
import { db } from "@/server/db/client";
import { deliveries } from "@/server/db/schema";
import { openVault } from "@/server/delivery/vault";
import { orderById } from "@/server/orders/transition";

/**
 * GET /api/orders/[id]/secret: the token, key-change codes or exam PINs of a delivered order (C6). Bearer secrets
 *, so only a wallet signed in with SIWE that paid for the order can read them. Never cached.
 */

const id = z.string().uuid();
const NO_STORE = { "cache-control": "no-store, private" };
const DELIVERED = new Set(["delivered", "released", "delivered_after_refund"]);

export async function GET(_request: Request, ctx: { params: Promise<{ id: string }> }) {
  await connection();
  const parsed = id.safeParse((await ctx.params).id);
  if (!parsed.success) return Response.json({ error: "not_found" }, { status: 404, headers: NO_STORE });

  const wallet = await sessionAddress();
  if (!wallet) return Response.json({ error: "signed_out" }, { status: 401, headers: NO_STORE });

  const order = await orderById(parsed.data);
  // The same answer for "no such order" and "not yours", so ids can't be probed.
  const me = wallet.toLowerCase();
  if (!order || (order.payer !== me && order.owner !== me)) {
    return Response.json({ error: "not_found" }, { status: 404, headers: NO_STORE });
  }
  if (!DELIVERED.has(order.status)) return Response.json({ error: "not_ready" }, { status: 404, headers: NO_STORE });

  const [delivery] = await db()
    .select({ secretEnc: deliveries.secretEnc })
    .from(deliveries)
    .where(eq(deliveries.orderId, order.id))
    .orderBy(desc(deliveries.createdAt))
    .limit(1);
  if (!delivery?.secretEnc) return Response.json({ error: "not_ready" }, { status: 404, headers: NO_STORE });

  return Response.json(openVault(delivery.secretEnc), { headers: NO_STORE });
}
