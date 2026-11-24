import { createHash } from "node:crypto";

import { eq } from "drizzle-orm";
import { after, connection } from "next/server";

import { serverEnv } from "@/config/env";
import { db } from "@/server/db/client";
import { webhookEvents } from "@/server/db/schema";
import { deliveryByRequestId, requery } from "@/server/delivery";
import { verifyFonbnkWebhook } from "@/server/providers/fonbnk/client";

/**
 * POST /api/webhooks/fonbnk: Fonbnk's `order-status-change` events (S14; docs: webhooks.md).
 *
 * The signature (SHA-256 of the raw body plus the hex SHA-256 of our webhook secret) is checked before anything
 * else. A good event is stored once and answered at once (Fonbnk waits 20 s at most), then our own status check asks
 * Fonbnk for the order: only that answer releases or refunds, so a replayed or out-of-order event changes nothing.
 */
export async function POST(request: Request) {
  await connection();
  const secret = serverEnv().FONBNK_WEBHOOK_SECRET;
  const raw = await request.text();
  if (!secret || !verifyFonbnkWebhook(raw, request.headers.get("x-signature"), secret)) {
    return Response.json({ error: "bad_signature" }, { status: 401 });
  }
  let body: { event?: string; data?: { order?: { _id?: unknown; merchantOrderParams?: unknown; status?: unknown } } };
  try {
    body = JSON.parse(raw);
  } catch {
    return Response.json({ ok: true });
  }
  const order = body.data?.order;
  // Todoku's reference on the order is its own order id, which is also the delivery's request id.
  const reference = typeof order?.merchantOrderParams === "string" ? order.merchantOrderParams : null;
  const bodySha256 = createHash("sha256").update(raw).digest("hex");
  const [stored] = await db()
    .insert(webhookEvents)
    .values({
      provider: "fonbnk",
      bodySha256,
      requestId: reference,
      // The phone number and email stay out of storage: only what the order's status needs.
      body: { event: body.event ?? null, orderId: order?._id ?? null, reference, status: order?.status ?? null },
    })
    .onConflictDoNothing()
    .returning({ id: webhookEvents.id });

  if (stored && body.event === "order-status-change" && reference) {
    after(async () => {
      try {
        const delivery = await deliveryByRequestId("fonbnk", reference);
        if (delivery) await requery(delivery.id);
        await db().update(webhookEvents).set({ processedAt: new Date() }).where(eq(webhookEvents.id, stored.id));
      } catch (error) {
        // The status ladder and the sweep still reach this order; the webhook only makes it faster.
        console.error("[webhook:fonbnk] follow-up check failed", error instanceof Error ? error.message : error);
      }
    });
  }
  return Response.json({ ok: true });
}
