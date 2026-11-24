import { and, eq, inArray, lt, notExists, sql } from "drizzle-orm";
import { type Hex, getAddress } from "viem";

import { DELIVERY, FLOAT, FONBNK, QUOTE, SWEEP } from "@/config/constants";
import { serverEnv } from "@/config/env";
import { todokuEscrowAbi as escrowAbi } from "@/lib/abi/escrow";
import { publicClient } from "@/server/chain/client";
import { db } from "@/server/db/client";
import { deliveries, drops, killSwitches, orders, providerFloat } from "@/server/db/schema";
import { overdueDeliveries, refundReasonForFailure, refusedAwaitingRetry } from "@/server/delivery";
import { enqueueOperator, enqueueRequery, enqueueTelegramOps, enqueueVend } from "@/server/jobs/queues";
import { ESCROWED_STATUSES } from "@/server/orders/machine";
import { transitionOrder } from "@/server/orders/transition";
import { merchantBalanceUsd } from "@/server/providers/fonbnk/airtime";
import { isFonbnkConfigured } from "@/server/providers/fonbnk/client";
import { isVtpassConfigured, parseBalance, vtpass } from "@/server/providers/vtpass/client";
import { refreshRate } from "@/server/rates";
import { sampleQiePrice } from "@/server/rates/qie";

/** The worker's timed jobs (pg-boss schedules). Each is safe to run twice or late. */

/** Unpaid quotes past their expiry (plus grace) stop reserving float and caps. A late payment still lands (held). */
export async function expireQuotes(): Promise<number> {
  const cutoff = new Date(Date.now() - QUOTE.expiryGraceSeconds * 1000);
  const stale = await db()
    .select({ id: orders.id })
    .from(orders)
    .where(
      and(
        inArray(orders.status, ["quoted", "awaiting_payment"]),
        lt(orders.quoteExpiresAt, cutoff),
        // A drop claim whose claimFromPot is signed or on its way is about to be held: let it land (C13).
        sql`not exists (select 1 from chain_txs t where t.purpose = 'claim_from_pot' and t.ref_id = ${orders.id}::text and t.status in ('signed', 'broadcast'))`,
      ),
    )
    .limit(500);
  let expired = 0;
  for (const { id } of stale) {
    const moved = await transitionOrder({ orderId: id, from: ["quoted", "awaiting_payment"], to: "expired", actor: "system" });
    if (moved) expired++;
  }
  return expired;
}

/**
 * The safety net behind every follow-up job: whatever a crash or a failed send left behind gets its job again.
 * This is what lets a worker be killed mid-order and still finish it after a restart.
 */
export async function sweep(): Promise<Record<string, number>> {
  const heldCutoff = new Date(Date.now() - SWEEP.heldWithoutDeliverySeconds * 1000);
  const settleCutoff = new Date(Date.now() - SWEEP.unsettledSeconds * 1000);
  const requeryCutoff = new Date(Date.now() - SWEEP.overdueRequerySeconds * 1000);

  const held = await db()
    .select({ id: orders.id })
    .from(orders)
    .where(
      and(
        eq(orders.status, "held"),
        lt(orders.updatedAt, heldCutoff),
        notExists(
          db()
            .select({ one: sql`1` })
            .from(deliveries)
            .where(and(eq(deliveries.orderId, orders.id), sql`${deliveries.dispatchedAt} is not null`)),
        ),
      ),
    )
    .limit(200);
  for (const { id } of held) await enqueueVend(id);

  const unsettled = await db()
    .select({ id: orders.id, status: orders.status, failureReason: orders.failureReason })
    .from(orders)
    .where(and(inArray(orders.status, ["delivered", "failed"]), lt(orders.updatedAt, settleCutoff)))
    .limit(200);
  for (const o of unsettled) {
    if (o.status === "delivered") await enqueueOperator({ action: "release", orderId: o.id });
    else await enqueueOperator({ action: "refund", orderId: o.id, reason: refundReasonForFailure(o.failureReason) });
  }

  const overdue = await overdueDeliveries(requeryCutoff);
  for (const d of overdue) await enqueueRequery(d.id);

  // A 019 refusal whose retry never ran (worker restarted): send it again now.
  const retryCutoff = new Date(Date.now() - (DELIVERY.duplicateRetrySeconds + SWEEP.overdueRequerySeconds) * 1000);
  for (const id of await refusedAwaitingRetry(retryCutoff)) await enqueueVend(id);

  return { held: held.length, unsettled: unsettled.length, requery: overdue.length };
}

export async function refreshRates(): Promise<void> {
  // Naira first; Kenya/Ghana/South Africa join when the Fonbnk route is switched on (S14).
  await refreshRate("NGN");
  // A QIE price sample a minute: rewards are priced from the median, which a brief pool move can't shift.
  await sampleQiePrice().catch((error) => console.warn("[rates] QIE price sample failed", error instanceof Error ? error.message : error));
}

/** The provider balance behind the float breaker (D8). Also closes an automatic breaker once money is back. */
export async function refreshFloat(): Promise<number | null> {
  if (!isVtpassConfigured()) return null;
  const response = await vtpass.balance();
  const balance = parseBalance(response.body);
  if (balance === null) return null;
  await db()
    .insert(providerFloat)
    .values({ provider: "vtpass", balanceLocal: balance.toFixed(2), currency: "NGN" })
    .onConflictDoUpdate({
      target: providerFloat.provider,
      set: { balanceLocal: balance.toFixed(2), checkedAt: new Date() },
    });
  if (balance < FLOAT.alertBelowNgn) {
    await enqueueTelegramOps(
      { kind: "float_low", detail: `VTpass balance ₦${Math.round(balance).toLocaleString("en-NG")}` },
      { singletonKey: "float_low", singletonSeconds: 3_600 },
    ).catch(() => undefined);
  }
  if (balance > 0) {
    await db()
      .update(killSwitches)
      .set({ enabled: false, reason: null, updatedAt: new Date() })
      .where(and(eq(killSwitches.key, "provider:vtpass"), eq(killSwitches.automatic, true), eq(killSwitches.enabled, true)));
  }
  return balance;
}

/** The Fonbnk float (S14): Todoku's USD merchant balance, which pays for airtime abroad. */
export async function refreshFonbnkFloat(): Promise<number | null> {
  if (!isFonbnkConfigured()) return null;
  const usd = await merchantBalanceUsd();
  if (usd === null) return null;
  await db()
    .insert(providerFloat)
    .values({ provider: "fonbnk", balanceLocal: usd.toFixed(2), currency: "USD" })
    .onConflictDoUpdate({ target: providerFloat.provider, set: { balanceLocal: usd.toFixed(2), checkedAt: new Date() } });
  if (usd < FONBNK.alertBelowUsd) {
    await enqueueTelegramOps(
      { kind: "float_low", detail: `Fonbnk balance $${usd.toFixed(2)}` },
      { singletonKey: "float_low_fonbnk", singletonSeconds: 3_600 },
    ).catch(() => undefined);
  }
  if (usd > 0) {
    // Only a pause the float breaker set by itself is lifted here; an operator's switch stays as it is.
    await db()
      .update(killSwitches)
      .set({ enabled: false, reason: null, updatedAt: new Date() })
      .where(and(eq(killSwitches.key, "provider:fonbnk"), eq(killSwitches.automatic, true), eq(killSwitches.enabled, true)));
  }
  return usd;
}

/**
 * Solvency: the escrow's QUSDC balance must cover everything it owes. If it ever does not (for example QUSDC's
 * admin burning balances, see the Trust docs), every new quote stops at once and operators are alerted.
 */
export async function checkSolvency(): Promise<{ balance: bigint; liabilities: bigint; dbHeld: bigint } | null> {
  const env = serverEnv();
  if (!env.ESCROW_ADDRESS) return null;
  const escrow = getAddress(env.ESCROW_ADDRESS);
  const [balance, liabilities] = await publicClient().readContract({
    address: escrow,
    abi: escrowAbi,
    functionName: "solvency",
  });

  const [row] = await db()
    .select({ total: sql<string>`coalesce(sum(${orders.amountQusdc}), 0)::text` })
    .from(orders)
    .where(and(eq(orders.escrowAddress, escrow.toLowerCase()), inArray(orders.status, [...ESCROWED_STATUSES])));
  // Drop pots are liabilities too (C13): what each live pot still holds, read from the pot itself.
  const pots = await db()
    .select({ potId: drops.potId })
    .from(drops)
    .where(and(eq(drops.escrowAddress, escrow.toLowerCase()), inArray(drops.status, ["live"])));
  let potsHeld = 0n;
  for (const { potId } of pots) {
    const pot = await publicClient().readContract({ address: escrow, abi: escrowAbi, functionName: "getPot", args: [potId as Hex] });
    potsHeld += BigInt(pot.balance);
  }
  const dbHeld = BigInt(row?.total ?? "0") + potsHeld;

  if (balance < liabilities) {
    const reason = "Escrow balance is below what it owes";
    await db()
      .insert(killSwitches)
      .values({ key: "global", enabled: true, automatic: true, reason })
      .onConflictDoUpdate({ target: killSwitches.key, set: { enabled: true, automatic: true, reason, updatedAt: new Date() } });
    console.error(`[solvency] INSOLVENT: balance ${balance} < liabilities ${liabilities}; all quotes paused`);
  }
  if (dbHeld !== liabilities) {
    // Normal for a few seconds while the indexer catches up; persistent drift is an ops alert.
    console.warn(`[solvency] chain liabilities ${liabilities} vs orders held in the database ${dbHeld}`);
  }
  return { balance, liabilities, dbHeld };
}
