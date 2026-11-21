import { and, desc, eq, gt, inArray, isNull, lt, ne, or } from "drizzle-orm";

import { DELIVERY, REFUND_REASON } from "@/config/constants";
import { serviceById } from "@/config/services";
import { decrypt, encrypt } from "@/server/crypto/pii";
import { db } from "@/server/db/client";
import { deliveries, killSwitches, orders } from "@/server/db/schema";
import { enqueueOperator, enqueueRequery, enqueueVend } from "@/server/jobs/queues";
import { type OrderRow, orderById, transitionOrder } from "@/server/orders/transition";
import { isVtpassConfigured, vtpass } from "@/server/providers/vtpass/client";
import { type VtpassOutcome, type VtpassReason, classifyVtpass } from "@/server/providers/vtpass/outcome";
import { buildRequestId, isRequestIdFromPastDay } from "@/server/providers/vtpass/request-id";

/**
 * Delivery: buy the item for an order the escrow holds, then turn the provider's answer into a release, a refund,
 * or another requery.
 *
 * The rules that keep money safe (rails-integration.md §1.6–1.8, D23):
 * - The request id is stored and the dispatch stamped *before* `pay` is called. A dispatched delivery is never paid
 *   again; it is only requeried. A crash between the stamp and the call is resolved by requery (`015` after the day ends).
 * - Only "delivered" releases. Only a definite failure refunds. Everything else waits for a requery.
 */

type DeliveryRow = typeof deliveries.$inferSelect;

const VEND_PAUSE_KEY = "vend_pause";
const VEND_PAUSE_RETRY_SECONDS = 60;

function refundReasonFor(reason: VtpassReason, kind: VtpassOutcome["kind"]): number {
  if (kind === "reversed") return REFUND_REASON.providerReversed;
  return refundReasonForFailure(reason);
}

/** The on-chain refund reason for an order's stored failure reason (the sweep re-sends refunds with it). */
export function refundReasonForFailure(failureReason: string | null): number {
  if (failureReason === "reversed") return REFUND_REASON.providerReversed;
  if (failureReason === "no_record") return REFUND_REASON.notDelivered;
  if (
    failureReason === "float_empty" ||
    failureReason === "biller_down" ||
    failureReason === "account_problem" ||
    failureReason?.startsWith("provider_")
  ) {
    return REFUND_REASON.providerUnavailable;
  }
  return REFUND_REASON.providerFailed;
}

function requiresSecret(order: OrderRow): boolean {
  const service = serviceById(order.serviceId);
  if (!service?.requiresSecret) return false;
  return service.kind !== "electricity" || order.meterType !== "postpaid";
}

async function switchEnabled(key: string): Promise<boolean> {
  const [row] = await db()
    .select({ enabled: killSwitches.enabled })
    .from(killSwitches)
    .where(eq(killSwitches.key, key))
    .limit(1);
  return Boolean(row?.enabled);
}

async function openFloatBreaker(provider: string): Promise<void> {
  await db()
    .insert(killSwitches)
    .values({ key: `provider:${provider}`, enabled: true, automatic: true, reason: "Provider balance is empty" })
    .onConflictDoUpdate({
      target: killSwitches.key,
      set: { enabled: true, automatic: true, reason: "Provider balance is empty", updatedAt: new Date() },
    });
  console.error(`[delivery] ${provider} float is empty: new quotes paused`);
}

/** Moves a held order to failed before anything was sent, and queues its refund. */
async function failBeforeDispatch(order: OrderRow, reason: string): Promise<void> {
  const moved = await transitionOrder({
    orderId: order.id,
    from: ["held"],
    to: "failed",
    actor: "delivery",
    detail: { reason },
    patch: { failureReason: reason },
  });
  if (moved) await enqueueOperator({ action: "refund", orderId: order.id, reason: REFUND_REASON.providerUnavailable });
}

/** Another order for the same biller account dispatched in the last 31 s (VTpass answers `019` to those). */
async function sameBillerBusyUntil(order: OrderRow): Promise<Date | null> {
  const since = new Date(Date.now() - DELIVERY.sameBillerGapSeconds * 1000);
  const [recent] = await db()
    .select({ dispatchedAt: deliveries.dispatchedAt })
    .from(deliveries)
    .innerJoin(orders, eq(orders.id, deliveries.orderId))
    .where(
      and(
        eq(orders.recipientHash, order.recipientHash),
        eq(orders.serviceId, order.serviceId),
        ne(orders.id, order.id),
        gt(deliveries.dispatchedAt, since),
      ),
    )
    .orderBy(desc(deliveries.dispatchedAt))
    .limit(1);
  if (!recent?.dispatchedAt) return null;
  return new Date(recent.dispatchedAt.getTime() + DELIVERY.sameBillerGapSeconds * 1000);
}

function payParams(order: OrderRow, requestId: string) {
  const recipient = decrypt(order.recipientEnc);
  const phone = order.contactPhoneEnc ? decrypt(order.contactPhoneEnc) : recipient;
  const amount = Number(order.amountLocal);
  const base = { requestId, serviceId: order.providerServiceId, amount, phone };
  switch (order.kind) {
    case "airtime":
      return { ...base, phone: recipient };
    case "data":
      return { ...base, billersCode: recipient, variationCode: order.variationCode ?? undefined };
    case "electricity":
      return { ...base, billersCode: recipient, variationCode: order.meterType ?? "prepaid" };
    case "tv":
      return {
        ...base,
        billersCode: recipient,
        variationCode: order.subscriptionType === "renew" ? undefined : (order.variationCode ?? undefined),
        subscriptionType: (order.subscriptionType as "renew" | "change" | null) ?? "change",
        quantity: order.quantity ?? undefined,
      };
    case "exam":
      return {
        ...base,
        billersCode: recipient === "-" ? undefined : recipient,
        variationCode: order.variationCode ?? undefined,
        quantity: order.quantity ?? 1,
      };
    default:
      return base;
  }
}

export type VendResult = "dispatched" | "skipped" | "deferred" | "failed";

/** The vend job. Safe to run twice: a second run finds the dispatched delivery and only requeries. */
export async function vend(orderId: string): Promise<VendResult> {
  const order = await orderById(orderId);
  if (!order || order.status !== "held") return "skipped";

  const [existing] = await db().select().from(deliveries).where(eq(deliveries.orderId, order.id)).limit(1);
  if (existing?.dispatchedAt) {
    // Sent before a crash: the order should already be delivering. Never pay twice; ask instead.
    await transitionOrder({ orderId: order.id, from: ["held"], to: "delivering", actor: "delivery", detail: { recovered: true } });
    await enqueueRequery(existing.id);
    return "skipped";
  }

  if (await switchEnabled(VEND_PAUSE_KEY)) {
    await enqueueVend(order.id, new Date(Date.now() + VEND_PAUSE_RETRY_SECONDS * 1000));
    return "deferred";
  }
  if (order.provider !== "vtpass") {
    await failBeforeDispatch(order, "provider_not_available");
    return "failed";
  }
  if (!isVtpassConfigured()) {
    await failBeforeDispatch(order, "provider_not_configured");
    return "failed";
  }
  if (await switchEnabled(`provider:${order.provider}`)) {
    await failBeforeDispatch(order, "provider_paused");
    return "failed";
  }

  const busyUntil = await sameBillerBusyUntil(order);
  if (busyUntil) {
    await enqueueVend(order.id, busyUntil);
    return "deferred";
  }

  // Stamp the dispatch (and freeze the request id) in the same transaction that moves the order to delivering.
  const now = new Date();
  const delivery = await db().transaction(async (tx) => {
    let row: DeliveryRow;
    if (existing) {
      const requestId = isRequestIdFromPastDay(existing.requestId, now) ? buildRequestId(now) : existing.requestId;
      [row] = await tx
        .update(deliveries)
        .set({ requestId, dispatchedAt: now, attempts: 1 })
        .where(eq(deliveries.id, existing.id))
        .returning();
    } else {
      [row] = await tx
        .insert(deliveries)
        .values({ orderId: order.id, provider: order.provider, requestId: buildRequestId(now), dispatchedAt: now, attempts: 1 })
        .returning();
    }
    const moved = await transitionOrder(
      { orderId: order.id, from: ["held"], to: "delivering", actor: "delivery", detail: { requestId: row.requestId } },
      tx,
    );
    if (!moved) throw new Error(`order ${order.id} left held while dispatching`);
    return row;
  });

  const response = await vtpass.pay(payParams(order, delivery.requestId));
  const outcome = classifyVtpass(response.body, {
    source: "pay",
    requiresSecret: requiresSecret(order),
    requestId: delivery.requestId,
  });
  await applyOutcome(delivery.id, outcome);
  return "dispatched";
}

/** The requery job: ask the provider about a dispatched delivery. */
export async function requery(deliveryId: string): Promise<VtpassOutcome | null> {
  const [delivery] = await db().select().from(deliveries).where(eq(deliveries.id, deliveryId)).limit(1);
  if (!delivery?.dispatchedAt) return null;
  const order = await orderById(delivery.orderId);
  if (!order) return null;
  // Settled orders are only re-checked by the late-outcome audit; failed-but-unrefunded ones still listen.
  if (!["delivering", "needs_review", "failed", "refunded", "reclaimed"].includes(order.status)) return null;
  if (!isVtpassConfigured()) return null;

  const response = await vtpass.requery(delivery.requestId);
  const outcome = classifyVtpass(response.body, {
    source: "requery",
    requiresSecret: requiresSecret(order),
    requestId: delivery.requestId,
  });
  await applyOutcome(delivery.id, outcome);
  return outcome;
}

function nextRequeryDelaySeconds(attempts: number): number {
  const ladder = DELIVERY.requeryLadderSeconds;
  return attempts - 1 < ladder.length ? ladder[attempts - 1] : DELIVERY.requeryEverySeconds;
}

/** Turns one provider answer into the order's next state. Idempotent: a repeated answer changes nothing. */
export async function applyOutcome(deliveryId: string, outcome: VtpassOutcome): Promise<void> {
  const [delivery] = await db().select().from(deliveries).where(eq(deliveries.id, deliveryId)).limit(1);
  if (!delivery) return;
  const order = await orderById(delivery.orderId);
  if (!order) return;

  await db()
    .update(deliveries)
    .set({
      lastCode: outcome.code,
      innerStatus: outcome.innerStatus,
      outcome: outcome.kind,
      providerTransactionId: outcome.transactionId ?? delivery.providerTransactionId,
      units: outcome.units ?? delivery.units,
      ...(outcome.secret ? { secretEnc: encrypt(outcome.secret) } : {}),
    })
    .where(eq(deliveries.id, delivery.id));

  if (outcome.floatEmpty) await openFloatBreaker(order.provider);
  const detail = { code: outcome.code, inner: outcome.innerStatus, reason: outcome.reason };

  switch (outcome.kind) {
    case "delivered": {
      const moved = await transitionOrder({
        orderId: order.id,
        from: ["delivering", "needs_review", "failed"],
        to: "delivered",
        actor: "provider",
        detail,
        patch: { deliveredAt: new Date(), failureReason: null },
      });
      if (moved) {
        await enqueueOperator({ action: "release", orderId: order.id });
        return;
      }
      // Delivered after the money already went back: keep the token, log the loss for the ops console.
      const late = await transitionOrder({
        orderId: order.id,
        from: ["refunded", "reclaimed"],
        to: "delivered_after_refund",
        actor: "provider",
        detail: { ...detail, loss: order.amountLocal },
        patch: { deliveredAt: new Date() },
      });
      if (late) console.error(`[delivery] order ${order.id} delivered after its refund: loss ${order.amountLocal} ${order.currency}`);
      return;
    }

    case "failed":
    case "reversed": {
      if (outcome.kind === "reversed" && order.status === "released") {
        await transitionOrder({ orderId: order.id, from: ["released"], to: "reversed", actor: "provider", detail });
        console.error(`[delivery] order ${order.id} reversed after release: refund it from the treasury`);
        return;
      }
      const moved = await transitionOrder({
        orderId: order.id,
        from: ["delivering", "needs_review", "delivered"],
        to: "failed",
        actor: "provider",
        detail,
        patch: { failureReason: outcome.reason },
      });
      if (moved) {
        await enqueueOperator({ action: "refund", orderId: order.id, reason: refundReasonFor(outcome.reason, outcome.kind) });
      }
      return;
    }

    case "pending": {
      if (!["delivering", "needs_review"].includes(order.status)) return;
      const attempts = delivery.attempts + 1;
      const next = new Date(Date.now() + nextRequeryDelaySeconds(attempts) * 1000);
      await db().update(deliveries).set({ attempts, nextRequeryAt: next }).where(eq(deliveries.id, delivery.id));

      const pendingFor = (Date.now() - (delivery.dispatchedAt?.getTime() ?? Date.now())) / 1000;
      if (order.status === "delivering" && pendingFor > DELIVERY.needsReviewAfterSeconds) {
        await transitionOrder({ orderId: order.id, from: ["delivering"], to: "needs_review", actor: "delivery", detail });
      }
      await enqueueRequery(delivery.id, next);
      return;
    }
  }
}

/**
 * Deliveries that should have been asked about by now (for the sweep): a requery that is overdue, or a dispatch
 * that never got an answer recorded (the process died between the stamp and the response).
 */
export async function overdueDeliveries(olderThan: Date): Promise<DeliveryRow[]> {
  const rows = await db()
    .select({ delivery: deliveries })
    .from(deliveries)
    .innerJoin(orders, eq(orders.id, deliveries.orderId))
    .where(
      and(
        inArray(orders.status, ["delivering", "needs_review"]),
        or(
          lt(deliveries.nextRequeryAt, olderThan),
          and(isNull(deliveries.nextRequeryAt), lt(deliveries.dispatchedAt, olderThan)),
        ),
      ),
    )
    .limit(200);
  return rows.map((r) => r.delivery);
}

/** The delivery for a provider request id (webhooks). */
export async function deliveryByRequestId(provider: string, requestId: string): Promise<DeliveryRow | null> {
  const [row] = await db()
    .select()
    .from(deliveries)
    .where(and(eq(deliveries.provider, provider), eq(deliveries.requestId, requestId)))
    .limit(1);
  return row ?? null;
}
