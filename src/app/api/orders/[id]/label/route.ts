import { eq } from "drizzle-orm";
import { connection } from "next/server";
import { z } from "zod";

import { AGENT } from "@/config/constants";
import { sessionAddress } from "@/server/auth/session";
import { encrypt } from "@/server/crypto/pii";
import { db } from "@/server/db/client";
import { orders } from "@/server/db/schema";
import { orderById } from "@/server/orders/transition";

/**
 * PUT /api/orders/[id]/label: the agent's own note of who a sale was for ("Mama Ngozi"), set from the review sheet
 * as the payment goes out, or changed later (C10). Encrypted; only the signed-in agent who paid can set or read it.
 */

const id = z.string().uuid();
const body = z.object({ label: z.string().max(200) });

export async function PUT(request: Request, ctx: { params: Promise<{ id: string }> }) {
  await connection();
  const headers = { "cache-control": "no-store, private" };
  const parsed = id.safeParse((await ctx.params).id);
  const input = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success || !input.success) return Response.json({ error: "bad_request" }, { status: 400, headers });
  const wallet = await sessionAddress();
  if (!wallet) return Response.json({ error: "signed_out" }, { status: 401, headers });
  const order = await orderById(parsed.data);
  if (!order || order.payer !== wallet.toLowerCase() || !order.agentId) {
    return Response.json({ error: "not_found" }, { status: 404, headers });
  }
  const label = input.data.label.replace(/\s+/g, " ").trim().slice(0, AGENT.customerLabelMax);
  await db()
    .update(orders)
    .set({ customerLabelEnc: label ? encrypt(label) : null, updatedAt: new Date() })
    .where(eq(orders.id, order.id));
  return Response.json({ label: label || null }, { headers });
}
