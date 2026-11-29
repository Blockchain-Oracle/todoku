import { and, asc, desc, eq, gt, inArray, isNull, lt, ne, or, sql } from "drizzle-orm";

import { DELIVERY, FONBNK, REFUND_REASON } from "@/config/constants";
import { serverEnv } from "@/config/env";
import { serviceById } from "@/config/services";
import { decrypt } from "@/server/crypto/pii";
import { db } from "@/server/db/client";
import { deliveries, killSwitches, orders } from "@/server/db/schema";
import { enqueueOperator, enqueueRequery, enqueueTelegramOps, enqueueVend } from "@/server/jobs/queues";
import { type OrderRow, orderById, transitionOrder } from "@/server/orders/transition";
import {
  type AirtimeCost,
  AirtimeRefused,
  airtimeCost,
  confirmIfWaiting,
  createAirtimeOrder,
  findAirtimeOrder,
  isDefiniteRefusal,
} from "@/server/providers/fonbnk/airtime";
import { isFonbnkConfigured } from "@/server/providers/fonbnk/client";
import { classifyFonbnk, refusedOutcome, unreachableOutcome } from "@/server/providers/fonbnk/outcome";
import { isVtpassConfigured, vtpass } from "@/server/providers/vtpass/client";
import {
  type VtpassOutcome,
  type VtpassReason,
  classifyVtpass,
  deliveryMismatch,
} from "@/server/providers/vtpass/outcome";
import { buildRequestId, isRequestIdFromPastDay } from "@/server/providers/vtpass/request-id";

import { sealVault } from "./vault";

/**
 * Delivery: buy the item for an order the escrow holds, then turn the provider's answer into a release, a refund,
 * or another requery.
 *
 * The rules that keep money safe:
 * - The request id is stored and the dispatch stamped *before* `pay` is called. A dispatched delivery is never paid
 *   again; it is only requeried. A crash between the stamp and the call is resolved by requery (`015` after the day ends).
 * - Only "delivered" releases. Only a definite failure refunds. Everything else waits for a requery.
 * - `019` (likely duplicate) is a refusal: that request bought nothing. The order is sent again with a fresh request
 *   id after `DELIVERY.duplicateRetrySeconds` (each try is its own delivery row), confirmed first by a requery of the
 *   refused one, until `DELIVERY.duplicateRetryWindowSeconds`; then it fails and refunds.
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

/** The newest delivery attempt of an order (an order has more than one only after a `019` refusal). */
async function latestDelivery(orderId: string): Promise<DeliveryRow | null> {
  const [row] = await db()
    .select()
    .from(deliveries)
    .where(eq(deliveries.orderId, orderId))
    .orderBy(desc(deliveries.createdAt))
    .limit(1);
  return row ?? null;
}

/**
 * Moves an order to failed before (another) purchase was sent, and queues its refund: held, or delivering while
 * waiting to retry after a `019` refusal.
 */
async function failBeforeDispatch(order: OrderRow, reason: string): Promise<void> {
  const moved = await transitionOrder({
    orderId: order.id,
    from: ["held", "delivering"],
    to: "failed",
    actor: "delivery",
    detail: { reason },
    patch: { failureReason: reason },
  });
  if (moved) await enqueueOperator({ action: "refund", orderId: order.id, reason: REFUND_REASON.providerUnavailable });
}

/**
 * A pay link is paid once. If a second payment slipped through anyway, the earlier one buys the bill and this
 * one goes back to its payer without buying anything.
 */
async function payLinkPaidBefore(order: OrderRow): Promise<boolean> {
  if (!order.payLinkId || !order.paidAt) return false;
  const [earlier] = await db()
    .select({ id: orders.id })
    .from(orders)
    .where(
      and(
        eq(orders.payLinkId, order.payLinkId),
        ne(orders.id, order.id),
        sql`${orders.paidAt} is not null`,
        sql`${orders.status} not in ('refunded', 'reclaimed', 'failed', 'expired', 'quoted', 'awaiting_payment')`,
        or(lt(orders.paidAt, order.paidAt), and(eq(orders.paidAt, order.paidAt), lt(orders.id, order.id))),
      ),
    )
    .limit(1);
  return Boolean(earlier);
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
    case "exam": {
      // VTpass reads `amount` as the price of ONE PIN and multiplies it by `quantity` (sandbox 2026-11-23: amount
      // 2700 with quantity 3 was charged 8100). Send the unit price, so it charges exactly what the escrow holds.
      const quantity = order.quantity ?? 1;
      return {
        ...base,
        amount: Math.round((amount / quantity) * 100) / 100,
        billersCode: recipient === "-" ? undefined : recipient,
        variationCode: order.variationCode ?? undefined,
        quantity,
      };
    }
    default:
      return base;
  }
}

export type VendResult = "dispatched" | "skipped" | "deferred" | "failed";


/** The vend job. Safe to run twice: a second run finds the dispatched delivery and only requeries. */
export async function vend(orderId: string): Promise<VendResult> {
  const order = await orderById(orderId);
  if (!order) return "skipped";
  const latest = await latestDelivery(order.id);
  // A retry after a 019 refusal: the order is delivering and its newest attempt was refused.
  const retrying = order.status === "delivering" && latest?.outcome === "refused";
  if (order.status !== "held" && !retrying) return "skipped";
  if (!retrying && (await payLinkPaidBefore(order))) {
    await failBeforeDispatch(order, "already_paid");
    return "failed";
  }

  const existing = retrying ? null : latest;
  if (existing?.dispatchedAt) {
    // Sent before a crash: the order should already be delivering. Never pay twice; ask instead.
    await transitionOrder({ orderId: order.id, from: ["held"], to: "delivering", actor: "delivery", detail: { recovered: true } });
    await enqueueRequery(existing.id);
    return "skipped";
  }

  if (retrying && latest) {
    // Keep the pause after a refusal, even when the sweep queued this job early.
    const readyAt = latest.updatedAt.getTime() + DELIVERY.duplicateRetrySeconds * 1000;
    if (Date.now() < readyAt) {
      await enqueueVend(order.id, new Date(readyAt));
      return "deferred";
    }
    // Make sure the refused request really bought nothing before buying again.
    const check = classifyVtpass((await vtpass.requery(latest.requestId)).body, {
      source: "requery",
      requiresSecret: requiresSecret(order),
      requestId: latest.requestId,
    });
    const nothingBought = check.code === "019" || check.code === "015";
    if (!nothingBought) {
      if (check.kind === "delivered" || check.kind === "failed" || check.kind === "reversed") {
        // A definite answer after all: follow it instead of buying again.
        await applyOutcome(latest.id, check);
        return "skipped";
      }
      // No answer (timeout, network): ask again later; never treat silence as "nothing bought".
      await enqueueVend(order.id, new Date(Date.now() + DELIVERY.duplicateRetrySeconds * 1000));
      return "deferred";
    }
  }

  if (await switchEnabled(VEND_PAUSE_KEY)) {
    await enqueueVend(order.id, new Date(Date.now() + VEND_PAUSE_RETRY_SECONDS * 1000));
    return "deferred";
  }
  if (order.provider !== "vtpass" && order.provider !== "fonbnk") {
    await failBeforeDispatch(order, "provider_not_available");
    return "failed";
  }
  if (!(order.provider === "fonbnk" ? isFonbnkConfigured() : isVtpassConfigured())) {
    await failBeforeDispatch(order, "provider_not_configured");
    return "failed";
  }
  if (await switchEnabled(`provider:${order.provider}`)) {
    await failBeforeDispatch(order, "provider_paused");
    return "failed";
  }

  let fonbnkCost: AirtimeCost | null = null;
  if (order.provider === "fonbnk") {
    // Price with Fonbnk before anything is recorded as sent: a hiccup here only means trying again shortly.
    const service = serviceById(order.serviceId);
    if (!service) {
      await failBeforeDispatch(order, "provider_not_available");
      return "failed";
    }
    try {
      fonbnkCost = await airtimeCost(service, Number(order.amountLocal));
    } catch (error) {
      const heldFor = (Date.now() - (order.paidAt?.getTime() ?? Date.now())) / 1000;
      if (isDefiniteRefusal(error) || heldFor > FONBNK.deadEndFailAfterSeconds) {
        await failBeforeDispatch(order, "provider_unavailable");
        return "failed";
      }
      await enqueueVend(order.id, new Date(Date.now() + FONBNK.retryAfterSeconds * 1000));
      return "deferred";
    }
  } else {
    const busyUntil = await sameBillerBusyUntil(order);
    if (busyUntil) {
      await enqueueVend(order.id, busyUntil);
      return "deferred";
    }
  }

  // Stamp the dispatch (and freeze the request id) in the same transaction that moves the order to delivering.
  const now = new Date();
  const delivery = await db().transaction(async (tx) => {
    // One sender at a time per order: lock it, then check nobody dispatched since we looked. (A partial unique
    // index also allows only one delivery per order that isn't a refused 019 attempt.)
    await tx.execute(sql`select id from ${orders} where ${orders.id} = ${order.id} for update`);
    const [newest] = await tx
      .select({ id: deliveries.id, dispatchedAt: deliveries.dispatchedAt })
      .from(deliveries)
      .where(eq(deliveries.orderId, order.id))
      .orderBy(desc(deliveries.createdAt))
      .limit(1);
    if (retrying ? newest?.id !== latest?.id : Boolean(newest?.dispatchedAt)) return null;

    let row: DeliveryRow;
    // Fonbnk's reference is the order id itself: one Fonbnk order per Todoku order, found again by it.
    const fresh = order.provider === "fonbnk" ? order.id : buildRequestId(now);
    if (existing) {
      const requestId =
        order.provider === "fonbnk" ? order.id : isRequestIdFromPastDay(existing.requestId, now) ? buildRequestId(now) : existing.requestId;
      [row] = await tx
        .update(deliveries)
        .set({ requestId, dispatchedAt: now, attempts: 1 })
        .where(eq(deliveries.id, existing.id))
        .returning();
    } else {
      [row] = await tx
        .insert(deliveries)
        .values({ orderId: order.id, provider: order.provider, requestId: fresh, dispatchedAt: now, attempts: 1 })
        .returning();
    }
    if (retrying) return row;
    const moved = await transitionOrder(
      { orderId: order.id, from: ["held"], to: "delivering", actor: "delivery", detail: { requestId: row.requestId } },
      tx,
    );
    if (!moved) throw new Error(`order ${order.id} left held while dispatching`);
    return row;
  });
  if (!delivery) return "skipped";
  if (order.provider === "fonbnk" && fonbnkCost) return dispatchFonbnk(order, delivery, fonbnkCost);

  const response = await vtpass.pay(payParams(order, delivery.requestId));
  const outcome = classifyVtpass(response.body, {
    source: "pay",
    requiresSecret: requiresSecret(order),
    requestId: delivery.requestId,
  });
  // Only the purchase call's own 019 is a refusal; a 019 seen later (requery, webhook) stays a plain "pending".
  if (outcome.code === "019") {
    await refusedAsDuplicate(order.id, delivery.id, outcome);
    return "deferred";
  }
  await applyOutcome(delivery.id, outcome);
  return "dispatched";
}

/**
 * Sends a Fonbnk airtime order. A definite refusal fails the order (the escrow refunds); any other error is
 * "unknown", and the status check looks the order up by Todoku's reference instead of sending it again.
 */
async function dispatchFonbnk(order: OrderRow, delivery: DeliveryRow, cost: AirtimeCost): Promise<VendResult> {
  const service = serviceById(order.serviceId)!;
  const phone = decrypt(order.recipientEnc);
  const forceFailure = serverEnv().FONBNK_ENV === "sandbox" && phone.endsWith(FONBNK.sandboxFailSuffix);
  const context = { dispatchedAt: delivery.dispatchedAt, amountLocal: Number(order.amountLocal) };
  try {
    const created = await createAirtimeOrder({ orderId: order.id, service, phone, payer: order.payer, cost, forceFailure });
    await db().update(deliveries).set({ providerTransactionId: created._id }).where(eq(deliveries.id, delivery.id));
    await applyOutcome(delivery.id, classifyFonbnk(created, context));
  } catch (error) {
    if (error instanceof AirtimeRefused) {
      await applyOutcome(delivery.id, refusedOutcome(error.code));
    } else {
      console.warn(`[delivery] fonbnk send for ${order.id} unclear:`, error instanceof Error ? error.message : error);
      await applyOutcome(delivery.id, classifyFonbnk(null, context));
    }
  }
  return "dispatched";
}

/** The Fonbnk status check: find the order (by id, else by our reference), confirm it if it waits for us, classify. */
async function requeryFonbnk(order: OrderRow, delivery: DeliveryRow): Promise<VtpassOutcome | null> {
  if (!isFonbnkConfigured()) return null;
  let found = await findAirtimeOrder(order.id, delivery.providerTransactionId);
  if (found && !delivery.providerTransactionId) {
    await db().update(deliveries).set({ providerTransactionId: found._id }).where(eq(deliveries.id, delivery.id));
  }
  const age = (Date.now() - (delivery.dispatchedAt?.getTime() ?? Date.now())) / 1000;
  if (found?.status === "deposit_awaiting" && age > FONBNK.confirmAfterSeconds) found = await confirmIfWaiting(found);
  const outcome = classifyFonbnk(found, { dispatchedAt: delivery.dispatchedAt, amountLocal: Number(order.amountLocal) });
  await applyOutcome(delivery.id, outcome);
  return outcome;
}

/** The requery job: ask the provider about a dispatched delivery. */
export async function requery(deliveryId: string): Promise<VtpassOutcome | null> {
  const [delivery] = await db().select().from(deliveries).where(eq(deliveries.id, deliveryId)).limit(1);
  // A refused attempt (019) bought nothing; the order's next attempt is the one to ask about.
  if (!delivery?.dispatchedAt || delivery.outcome === "refused") return null;
  const order = await orderById(delivery.orderId);
  if (!order) return null;
  // Settled orders are only re-checked by the late-outcome audit; failed-but-unrefunded ones still listen.
  if (!["delivering", "needs_review", "failed", "refunded", "reclaimed"].includes(order.status)) return null;
  if (order.provider === "fonbnk") {
    try {
      return await requeryFonbnk(order, delivery);
    } catch (error) {
      // Fonbnk unreachable: ask again on the ladder; silence is never an answer.
      console.warn(`[delivery] fonbnk status for ${order.id} unavailable:`, error instanceof Error ? error.message : error);
      const pending = unreachableOutcome();
      await applyOutcome(delivery.id, pending);
      return pending;
    }
  }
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
      ...(outcome.details ? { details: outcome.details } : {}),
      // Only a delivered answer's token is the buyer's: a pending or reversed echo is never kept or shown.
      ...(outcome.kind === "delivered" && outcome.vault ? { secretEnc: sealVault(outcome.vault) } : {}),
    })
    .where(eq(deliveries.id, delivery.id));

  if (outcome.floatEmpty) await openFloatBreaker(order.provider);
  const detail = { code: outcome.code, inner: outcome.innerStatus, reason: outcome.reason };


  switch (outcome.kind) {
    case "delivered": {
      // Delivered, but not what was paid for (VTpass charged another amount, or fewer PINs came back): the money
      // stays in the escrow and an operator decides, instead of releasing on a mismatch.
      const mismatch = deliveryMismatch(order, outcome);
      if (mismatch && ["delivering", "needs_review"].includes(order.status)) {
        if (order.status === "delivering") {
          await transitionOrder({
            orderId: order.id,
            from: ["delivering"],
            to: "needs_review",
            actor: "delivery",
            detail: { ...detail, mismatch },
            patch: { failureReason: "amount_mismatch" },
          });
        }
        console.error(`[delivery] order ${order.id} delivered with a mismatch: ${JSON.stringify(mismatch)}`);
        return;
      }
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
        const reversed = await transitionOrder({ orderId: order.id, from: ["released"], to: "reversed", actor: "provider", detail });
        // Rewards on an order that ends up refunded are voided, or taken back from the next payout if already sent.
        if (reversed) await (await import("@/server/rewards")).offsetRewards(order.id);
        console.error(`[delivery] order ${order.id} reversed after release: refund it from the treasury`);
        if (reversed) {
          await enqueueTelegramOps({
            kind: "reversed",
            ref: order.id,
            detail: `Send ${Number(order.amountQusdc) / 1e6} QUSDC from the treasury to ${order.payer}, then record the tx in /ops.`,
          }).catch(() => undefined);
        }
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
 * VTpass refused this attempt as a likely duplicate, so nothing was bought. Within the retry window the order is
 * sent again (a new delivery row and request id) after a pause; past it, it fails and the escrow refunds it.
 */
async function refusedAsDuplicate(orderId: string, deliveryId: string, outcome: VtpassOutcome): Promise<void> {
  await db()
    .update(deliveries)
    .set({ lastCode: outcome.code, innerStatus: outcome.innerStatus, outcome: "refused", nextRequeryAt: null, updatedAt: new Date() })
    .where(eq(deliveries.id, deliveryId));
  const order = await orderById(orderId);
  if (!order || order.status !== "delivering") return;
  const detail = { code: outcome.code, inner: outcome.innerStatus, reason: outcome.reason };
  const [first] = await db()
    .select({ at: deliveries.dispatchedAt })
    .from(deliveries)
    .where(eq(deliveries.orderId, order.id))
    .orderBy(asc(deliveries.createdAt))
    .limit(1);
  const since = (Date.now() - (first?.at?.getTime() ?? Date.now())) / 1000;
  if (since < DELIVERY.duplicateRetryWindowSeconds) {
    await enqueueVend(order.id, new Date(Date.now() + DELIVERY.duplicateRetrySeconds * 1000));
    return;
  }
  const moved = await transitionOrder({
    orderId: order.id,
    from: ["delivering"],
    to: "failed",
    actor: "provider",
    detail,
    patch: { failureReason: "duplicate" },
  });
  if (moved) await enqueueOperator({ action: "refund", orderId: order.id, reason: REFUND_REASON.providerFailed });
}

/** Orders waiting to be sent again after a 019 whose retry job went missing (for the sweep). */
export async function refusedAwaitingRetry(olderThan: Date): Promise<string[]> {
  const rows = await db()
    .selectDistinctOn([deliveries.orderId], { orderId: deliveries.orderId, outcome: deliveries.outcome, at: deliveries.updatedAt })
    .from(deliveries)
    .innerJoin(orders, eq(orders.id, deliveries.orderId))
    .where(eq(orders.status, "delivering"))
    .orderBy(deliveries.orderId, desc(deliveries.createdAt))
    .limit(500);
  return rows.filter((r) => r.outcome === "refused" && r.at < olderThan).map((r) => r.orderId);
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
        or(isNull(deliveries.outcome), ne(deliveries.outcome, "refused")),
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
