import { desc, eq } from "drizzle-orm";
import { connection } from "next/server";
import { z } from "zod";

import { type ShopReceipt, type ShopReceipts, agentRow } from "@/server/agents";
import { sessionAddress } from "@/server/auth/session";
import { decrypt } from "@/server/crypto/pii";
import { db } from "@/server/db/client";
import { deliveries } from "@/server/db/schema";
import { openVault } from "@/server/delivery/vault";
import type { DeliveryVault } from "@/server/providers/vtpass/outcome";
import { orderById } from "@/server/orders/transition";
import { orderView } from "@/server/orders/view";

/**
 * GET /api/agent/receipts?ids=<id>,<id>: what a shop receipt prints (C6, C10, D13): the order, the agent's private
 * customer note and, once delivered, the token or PINs. Only the wallet that paid (signed in) gets an order back;
 * others are left out, the same as orders that don't exist.
 */

const ids = z.array(z.string().uuid()).min(1).max(20);
const DELIVERED = new Set(["delivered", "released", "delivered_after_refund"]);

/** Decrypts one field; an unreadable one prints as blank instead of failing the whole batch. */
function readSecret(enc: string | null): string | null {
  if (!enc) return null;
  try {
    return decrypt(enc);
  } catch {
    return null;
  }
}

export async function GET(request: Request) {
  await connection();
  const headers = { "cache-control": "no-store, private" };
  const wallet = await sessionAddress();
  if (!wallet) return Response.json({ error: "signed_out" }, { status: 401, headers });
  const parsed = ids.safeParse((new URL(request.url).searchParams.get("ids") ?? "").split(",").filter(Boolean));
  if (!parsed.success) return Response.json({ error: "bad_request" }, { status: 400, headers });

  const receipts: ShopReceipt[] = [];
  for (const id of parsed.data) {
    const order = await orderById(id);
    if (!order || order.payer !== wallet.toLowerCase()) continue;
    let vault: DeliveryVault | null = null;
    if (DELIVERED.has(order.status)) {
      const [delivery] = await db()
        .select({ secretEnc: deliveries.secretEnc })
        .from(deliveries)
        .where(eq(deliveries.orderId, order.id))
        .orderBy(desc(deliveries.createdAt))
        .limit(1);
      try {
        vault = delivery?.secretEnc ? openVault(delivery.secretEnc) : null;
      } catch {
        vault = null; // One unreadable vault doesn't stop the other receipts printing.
      }
    }
    receipts.push({
      view: await orderView(order),
      discountLocal: Number(order.discountLocal),
      batchId: order.batchId,
      recipient: order.surface !== "demo_line" ? (readSecret(order.recipientEnc)?.replace(/^-$/, "") || null) : null,
      customerLabel: readSecret(order.customerLabelEnc),
      vault,
    });
  }
  const agent = await agentRow(wallet);
  const body: ShopReceipts = {
    shop: agent
      ? {
          shopName: agent.shopName,
          area: agent.area,
          phone: readSecret(agent.phoneEnc) ?? "",
          handle: agent.handle,
          printWidth: agent.printWidth,
        }
      : null,
    receipts,
  };
  return Response.json(body, { headers });
}
