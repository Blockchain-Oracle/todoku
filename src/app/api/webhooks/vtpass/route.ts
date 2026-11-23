import { createHash } from "node:crypto";

import { eq } from "drizzle-orm";
import { after, connection } from "next/server";

import { db } from "@/server/db/client";
import { webhookEvents } from "@/server/db/schema";
import { deliveryByRequestId, requery } from "@/server/delivery";
import { redactSecrets } from "@/server/providers/vtpass/outcome";

/**
 * POST /api/webhooks/vtpass: VTpass "transaction-update" callbacks (rails-integration.md §1.8).
 *
 * VTpass does not sign its webhooks, so the body is only a hint: it is stored, acknowledged at once with the reply
 * VTpass expects, and then answered by asking VTpass ourselves (requery). Only that answer can release or refund.
 * Unknown request ids are acknowledged and ignored.
 */

const ACK = { response: "success" } as const;

export async function POST(request: Request) {
  await connection();
  const raw = await request.text();
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return Response.json(ACK);
  }

  const data = (body as { type?: string; data?: { requestId?: unknown } } | null) ?? {};
  const requestId = typeof data.data?.requestId === "string" ? data.data.requestId : null;
  const bodySha256 = createHash("sha256").update(raw).digest("hex");

  const [stored] = await db()
    .insert(webhookEvents)
    // Stored without tokens or PINs: the follow-up requery puts them in the encrypted vault.
    .values({ provider: "vtpass", bodySha256, requestId, body: redactSecrets(body) as object })
    .onConflictDoNothing()
    .returning({ id: webhookEvents.id });

  if (stored && data.type === "transaction-update" && requestId) {
    after(async () => {
      try {
        const delivery = await deliveryByRequestId("vtpass", requestId);
        if (delivery) await requery(delivery.id);
        await db()
          .update(webhookEvents)
          .set({ processedAt: new Date() })
          .where(eq(webhookEvents.id, stored.id));
      } catch (error) {
        // The requery ladder and the sweep still reach this order; the webhook only makes it faster.
        console.error("[webhook:vtpass] follow-up requery failed", error instanceof Error ? error.message : error);
      }
    });
  }

  return Response.json(ACK);
}

