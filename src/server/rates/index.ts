import { and, desc, eq, gte, notLike } from "drizzle-orm";

import { QUOTE } from "@/config/constants";
import { db } from "@/server/db/client";
import { rateSnapshots } from "@/server/db/schema";

/**
 * Local currency per 1 USD (D6).
 *
 * - NGN, KES: Paycrest's public rate for selling USDC into that currency. That is the market rate at which the
 *   business actually turns QUSDC back into naira/shillings, so it is the honest cost of the bill.
 * - GHS, ZAR: open.er-api.com (keyless, daily), because Paycrest has no cedi or rand corridor.
 *
 * Nigeria's official rate (open.er-api ≈ ₦1,353 on 2026-11-20) differs from the market rate (Paycrest ≈ ₦1,431)
 * by design, so the two are never cross-checked for NGN. A rate older than `MAX_RATE_AGE_SECONDS` stops quoting.
 */

export type RateCurrency = "NGN" | "KES" | "GHS" | "ZAR";

export interface Rate {
  currency: RateCurrency;
  /** Local units per 1 USD, before margin. */
  localPerUsd: number;
  marginBps: number;
  source: string;
  snapshotId: number;
  fetchedAt: Date;
}

/** Quote with a stale rate never: refuse instead. */
const MAX_RATE_AGE_SECONDS = 10 * 60;
const PAYCREST_SAMPLE_USD = 10;

async function fetchJson(url: string): Promise<unknown> {
  const response = await fetch(url, { signal: AbortSignal.timeout(10_000), cache: "no-store" });
  if (!response.ok) throw new Error(`${url} → HTTP ${response.status}`);
  return response.json();
}

async function fromPaycrest(currency: "NGN" | "KES"): Promise<number> {
  const body = (await fetchJson(
    `https://api.paycrest.io/v1/rates/USDC/${PAYCREST_SAMPLE_USD}/${currency}`,
  )) as { status?: string; data?: unknown };
  const rate = Number(body.data);
  if (body.status !== "success" || !Number.isFinite(rate) || rate <= 0) throw new Error("Paycrest rate unavailable");
  return rate;
}

async function fromOpenErApi(currency: RateCurrency): Promise<number> {
  const body = (await fetchJson("https://open.er-api.com/v6/latest/USD")) as {
    result?: string;
    rates?: Record<string, number>;
  };
  const rate = body.rates?.[currency];
  if (body.result !== "success" || !rate || rate <= 0) throw new Error("open.er-api rate unavailable");
  return rate;
}

const SOURCES: Record<RateCurrency, { name: string; fetch: () => Promise<number> }> = {
  NGN: { name: "paycrest:USDC/NGN", fetch: () => fromPaycrest("NGN") },
  KES: { name: "paycrest:USDC/KES", fetch: () => fromPaycrest("KES") },
  GHS: { name: "open.er-api:USD/GHS", fetch: () => fromOpenErApi("GHS") },
  ZAR: { name: "open.er-api:USD/ZAR", fetch: () => fromOpenErApi("ZAR") },
};

/** Fetches a fresh rate and stores a snapshot. Used by the worker's refresh job and on cache miss. */
export async function refreshRate(currency: RateCurrency): Promise<Rate> {
  const source = SOURCES[currency];
  const localPerUsd = await source.fetch();
  const [row] = await db()
    .insert(rateSnapshots)
    .values({ currency, localPerUsd: localPerUsd.toFixed(6), marginBps: QUOTE.rateMarginBps, source: source.name })
    .returning();
  return {
    currency,
    localPerUsd,
    marginBps: row.marginBps,
    source: row.source,
    snapshotId: row.id,
    fetchedAt: row.createdAt,
  };
}

/** The latest snapshot younger than the cache window, refreshed when needed; throws when no fresh rate exists. */
export async function currentRate(currency: RateCurrency): Promise<Rate> {
  const freshAfter = new Date(Date.now() - QUOTE.rateCacheSeconds * 1000);
  const [cached] = await db()
    .select()
    .from(rateSnapshots)
    .where(and(eq(rateSnapshots.currency, currency), gte(rateSnapshots.createdAt, freshAfter), notLike(rateSnapshots.source, "fonbnk:%")))
    .orderBy(desc(rateSnapshots.createdAt))
    .limit(1);
  if (cached) {
    return {
      currency,
      localPerUsd: Number(cached.localPerUsd),
      marginBps: cached.marginBps,
      source: cached.source,
      snapshotId: cached.id,
      fetchedAt: cached.createdAt,
    };
  }

  try {
    return await refreshRate(currency);
  } catch (error) {
    // Fall back to a recent (not fresh) snapshot rather than quoting blind.
    const usableAfter = new Date(Date.now() - MAX_RATE_AGE_SECONDS * 1000);
    const [recent] = await db()
      .select()
      .from(rateSnapshots)
      .where(and(eq(rateSnapshots.currency, currency), gte(rateSnapshots.createdAt, usableAfter), notLike(rateSnapshots.source, "fonbnk:%")))
      .orderBy(desc(rateSnapshots.createdAt))
      .limit(1);
    if (!recent) throw new Error(`No usable ${currency} rate: ${error instanceof Error ? error.message : error}`);
    return {
      currency,
      localPerUsd: Number(recent.localPerUsd),
      marginBps: recent.marginBps,
      source: recent.source,
      snapshotId: recent.id,
      fetchedAt: recent.createdAt,
    };
  }
}

/**
 * Micro-QUSDC for a local-currency amount, rounded up so the business never sells below cost.
 * The margin lowers the local-per-USD rate, so the payer covers it in QUSDC.
 */
export function localToMicroQusdc(amountLocal: number, rate: Pick<Rate, "localPerUsd" | "marginBps">): bigint {
  const effective = rate.localPerUsd * (1 - rate.marginBps / 10_000);
  const usd = amountLocal / effective;
  return BigInt(Math.ceil(usd * 1_000_000));
}

/**
 * A rate taken from what one order actually costs (S14: airtime abroad is priced from Fonbnk's own quote, Fonbnk's
 * fee included). Stored like any snapshot so the order keeps it, but never reused as a market rate.
 */
export async function rateFromCost(currency: RateCurrency, amountLocal: number, costUsd: number): Promise<Rate> {
  const localPerUsd = amountLocal / costUsd;
  const [row] = await db()
    .insert(rateSnapshots)
    .values({ currency, localPerUsd: localPerUsd.toFixed(6), marginBps: QUOTE.rateMarginBps, source: "fonbnk:quote" })
    .returning();
  return { currency, localPerUsd, marginBps: row.marginBps, source: row.source, snapshotId: row.id, fetchedAt: row.createdAt };
}
