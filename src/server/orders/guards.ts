import { and, eq, gte, inArray, sql } from "drizzle-orm";

import { FLOAT, FONBNK, LIMITS } from "@/config/constants";
import type { ServiceEntry } from "@/config/services";
import { db } from "@/server/db/client";
import { killSwitches, orders, providerFloat } from "@/server/db/schema";

import { FLOAT_RESERVING_STATUSES } from "./machine";

/**
 * The checks every quote passes, whatever surface asked for it (binding rule 2): kill switches, the float
 * circuit breaker (D8), spending caps (D5) and duplicate guards. Each failure carries a code the UI turns into copy.
 */

export type GuardCode =
  | "paused"
  | "float_low"
  | "over_order_cap"
  | "over_daily_cap"
  | "in_flight"
  | "possible_duplicate";

export class GuardError extends Error {
  constructor(
    readonly code: GuardCode,
    message: string,
  ) {
    super(message);
    this.name = "GuardError";
  }
}

/** Keys checked for a quote, most general first. */
export function killSwitchKeys(service: ServiceEntry, surface: string, asset: string): string[] {
  return [
    "global",
    `surface:${surface}`,
    `provider:${service.provider}`,
    `kind:${service.kind}`,
    `service:${service.id}`,
    `asset:${asset}`,
  ];
}

export async function assertNotPaused(keys: string[]): Promise<void> {
  const rows = await db()
    .select({ key: killSwitches.key, reason: killSwitches.reason })
    .from(killSwitches)
    .where(and(inArray(killSwitches.key, keys), eq(killSwitches.enabled, true)))
    .limit(1);
  // The reason is shown to payers; without one, a plain line rather than the internal switch name.
  if (rows.length) throw new GuardError("paused", rows[0].reason ?? "This part of Todoku is paused right now");
}

/** Naira (or local currency) already promised to orders that have not finished vending. */
/** What in-flight orders hold of a provider's float: naira for VTpass, USD for Fonbnk (its merchant balance). */
export async function reservedLocal(provider: string): Promise<number> {
  const amount = provider === "fonbnk" ? sql`${orders.amountQusdc}::numeric / 1000000` : sql`${orders.amountLocal}`;
  const [row] = await db()
    .select({ total: sql<string>`coalesce(sum(${amount}), 0)` })
    .from(orders)
    .where(
      and(
        eq(orders.provider, provider),
        inArray(orders.status, [...FLOAT_RESERVING_STATUSES]),
        // An unpaid quote holds float only while it can still be paid; expired ones wait for the sweeper.
        sql`(${orders.status} <> 'quoted' or ${orders.quoteExpiresAt} > now())`,
      ),
    );
  return Number(row?.total ?? 0);
}

/** What a quote line is, for telling a re-quote of the same thing apart from a new purchase. */
export interface LineKey {
  recipientHash: string;
  serviceId: string;
  amountLocal: number;
}

const lineKey = (k: { recipientHash: string; serviceId: string; amountLocal: number | string }) =>
  `${k.recipientHash}|${k.serviceId}|${Number(k.amountLocal).toFixed(2)}`;

/**
 * Refuse to take money the provider float cannot cover. The payer's own
 * live quotes for the very lines being asked again (QIE ↔ QUSDC switched on the review sheet) are the same purchase,
 * so they aren't reserved twice.
 */
export async function assertFloat(
  provider: string,
  amountLocal: number,
  requote?: { payer: string; lines: LineKey[] },
): Promise<void> {
  const [float] = await db().select().from(providerFloat).where(eq(providerFloat.provider, provider)).limit(1);
  if (!float) throw new GuardError("float_low", "Provider balance unknown");
  let reserved = await reservedLocal(provider);
  if (requote?.lines.length) {
    const asking = new Set(requote.lines.map(lineKey));
    const mine = await db()
      .select({ recipientHash: orders.recipientHash, serviceId: orders.serviceId, amountLocal: orders.amountLocal, amountQusdc: orders.amountQusdc })
      .from(orders)
      .where(
        and(
          eq(orders.payer, requote.payer),
          eq(orders.provider, provider),
          eq(orders.status, "quoted"),
          sql`${orders.quoteExpiresAt} > now()`,
        ),
      );
    const held = (q: (typeof mine)[number]) => (provider === "fonbnk" ? Number(q.amountQusdc) / 1_000_000 : Number(q.amountLocal));
    reserved -= mine.filter((q) => asking.has(lineKey(q))).reduce((sum, q) => sum + held(q), 0);
  }
  const available = Number(float.balanceLocal) - Math.max(0, reserved);
  const buffer =
    provider === "fonbnk"
      ? Math.max(FONBNK.minBufferUsd, amountLocal * FONBNK.bufferShare)
      : Math.max(FLOAT.minBufferNgn, amountLocal * FLOAT.bufferShare);
  if (available < amountLocal + buffer) throw new GuardError("float_low", "Provider balance is too low right now");
}

export function assertOrderCap(amountMicro: bigint): void {
  if (amountMicro > BigInt(LIMITS.maxOrderQusdc) * 1_000_000n) {
    throw new GuardError("over_order_cap", `Orders are limited to ${LIMITS.maxOrderQusdc} QUSDC`);
  }
}

/** Live prices one wallet may hold for the same line: the review sheet makes one in QIE and one in QUSDC. */
const MAX_LIVE_COPIES = 2;

/**
 * Rolling 24 h spend, counting orders whose money is or was in the escrow (failed and refunded included), plus
 * every quote that can still be paid, so several quotes taken at once can't add up past the cap. Live quotes for
 * the very lines being asked again (QIE ↔ QUSDC switched) are replaced by this one, so they aren't counted twice;
 * a third live price for the same line is refused, since each copy could still be paid on chain.
 */
export async function assertDailyCap(payer: string, amountMicro: bigint, verified: boolean, current: LineKey[] = []): Promise<void> {
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const [row] = await db()
    .select({ total: sql<string>`coalesce(sum(${orders.amountQusdc}), 0)` })
    .from(orders)
    .where(
      and(
        // The person: their own wallet, or the owner of a bill paid through its inbox address (S4).
        sql`coalesce(${orders.owner}, ${orders.payer}) = ${payer}`,
        gte(orders.createdAt, since),
        sql`${orders.status} not in ('quoted', 'expired')`,
        // Drop claims are paid from a pot the funder already paid into: they aren't new spending.
        sql`${orders.surface} <> 'drop'`,
      ),
    );
  const live = await db()
    .select({
      recipientHash: orders.recipientHash,
      serviceId: orders.serviceId,
      amountLocal: orders.amountLocal,
      copies: sql<number>`count(*)::int`,
      total: sql<string>`sum(${orders.amountQusdc})`,
    })
    .from(orders)
    .where(
      and(
        sql`coalesce(${orders.owner}, ${orders.payer}) = ${payer}`,
        eq(orders.status, "quoted"),
        sql`${orders.quoteExpiresAt} > now()`,
        sql`${orders.surface} <> 'drop'`,
      ),
    )
    .groupBy(orders.recipientHash, orders.serviceId, orders.amountLocal);
  const asking = new Set(current.map(lineKey));
  if (live.some((q) => asking.has(lineKey(q)) && q.copies >= MAX_LIVE_COPIES)) {
    throw new GuardError("in_flight", "You already have a price for this. Use it, or wait a minute");
  }
  const liveTotal = live.filter((q) => !asking.has(lineKey(q))).reduce((sum, q) => sum + BigInt(q.total), 0n);
  const capQusdc = verified ? LIMITS.dailyPerVerifiedWalletQusdc : LIMITS.dailyPerWalletQusdc;
  if (BigInt(row?.total ?? "0") + liveTotal + amountMicro > BigInt(capQusdc) * 1_000_000n) {
    throw new GuardError("over_daily_cap", `Daily limit is ${capQusdc} QUSDC`);
  }
}

/**
 * - An order to the same recipient that is still in flight blocks a new one (VTpass 019 and double vends).
 * - The same recipient, service and amount paid in the last 24 h needs an explicit "pay again".
 */
export async function assertNotDuplicate(input: {
  recipientHash: string;
  serviceId: string;
  amountLocal: number;
  confirmRepeat: boolean;
}): Promise<void> {
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const recent = await db()
    .select({ status: orders.status, amountLocal: orders.amountLocal })
    .from(orders)
    .where(
      and(
        eq(orders.recipientHash, input.recipientHash),
        eq(orders.serviceId, input.serviceId),
        gte(orders.createdAt, since),
        sql`${orders.status} not in ('quoted', 'expired')`,
      ),
    );
  // awaiting_payment counts: a payment already sent for this recipient must not be followed by a second one.
  if (recent.some((o) => ["awaiting_payment", "held", "delivering", "needs_review"].includes(o.status))) {
    throw new GuardError("in_flight", "An order to this recipient is still being delivered");
  }
  const sameAmountDelivered = recent.some(
    (o) => ["delivered", "released"].includes(o.status) && Number(o.amountLocal) === input.amountLocal,
  );
  if (sameAmountDelivered && !input.confirmRepeat) {
    throw new GuardError("possible_duplicate", "The same amount went to this recipient in the last 24 hours");
  }
}

/**
 * Gifts to the demo line all go to one number, so the per-recipient in-flight rule would let only one visitor
 * gift at a time. Each gift is its own paid order: the rule becomes one open gift per payer. Dispatches to the line
 * are still spaced (same-biller gap) and a VTpass 019 is retried, so concurrent gifts settle on their own.
 */
export async function assertNoOpenGift(payer: string): Promise<void> {
  const [open] = await db()
    .select({ id: orders.id })
    .from(orders)
    .where(
      and(
        sql`coalesce(${orders.owner}, ${orders.payer}) = ${payer.toLowerCase()}`,
        eq(orders.surface, "demo_line"),
        inArray(orders.status, ["awaiting_payment", "held", "delivering", "needs_review"]),
      ),
    )
    .limit(1);
  if (open) throw new GuardError("in_flight", "Your last gift is still on its way");
}
