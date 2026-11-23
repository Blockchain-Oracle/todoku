import { and, eq, gte, sql } from "drizzle-orm";

import { REWARDS } from "@/config/constants";
import { quoteQieForExactQusdc } from "@/server/chain/qiedex";
import { db } from "@/server/db/client";
import { rateSnapshots } from "@/server/db/schema";

/**
 * The QIE price from QIEDEX: how much QIE buys exactly 1 QUSDC, cached for 30 seconds. Balances in naira, the
 * cashback preview and reward amounts all read it from here.
 */

const CACHE_MS = 30_000;
const globals = globalThis as unknown as { __todokuQiePrice?: { at: number; qiePerUsd: number } };

export async function qiePerUsd(): Promise<number> {
  const cached = globals.__todokuQiePrice;
  if (cached && Date.now() - cached.at < CACHE_MS) return cached.qiePerUsd;
  const quote = await quoteQieForExactQusdc(1_000_000n);
  const value = Number(quote.amountInWei) / 1e18;
  if (!(value > 0)) throw new Error("QIEDEX returned no price");
  globals.__todokuQiePrice = { at: Date.now(), qiePerUsd: value };
  return value;
}

/** Naira → QIE wei at today's rates (local per USD from the D6 rate, QIE per USD from QIEDEX). */
export function localToQieWei(amountLocal: number, localPerUsd: number, qiePerUsdValue: number): bigint {
  const qie = (amountLocal / localPerUsd) * qiePerUsdValue;
  return BigInt(Math.floor(qie * 1e12)) * 1_000_000n; // 12 decimals of precision is plenty for rewards
}

// ── A price that can't be pushed for a minute (rewards) ───────────────────────────────────────

/** Stores one QIE price sample (QIE per USD, from QIEDEX) next to the naira snapshots; the rates job calls it. */
export async function sampleQiePrice(): Promise<number> {
  const value = await qiePerUsd();
  await db()
    .insert(rateSnapshots)
    .values({ currency: "QIE", localPerUsd: value.toFixed(6), marginBps: 0, source: "qiedex" });
  return value;
}

/**
 * QIE per USD for paying rewards: the live price or the median of the last `REWARDS.priceWindowMinutes`, whichever
 * gives fewer QIE. A pool pushed down for a minute (QIE looks cheap, so a naira reward looks like lots of QIE)
 * moves the live price, not the median, so it can't inflate rewards.
 */
export async function rewardQiePerUsd(): Promise<number> {
  const live = await qiePerUsd();
  const [row] = await db()
    .select({ median: sql<string | null>`percentile_cont(0.5) within group (order by ${rateSnapshots.localPerUsd})` })
    .from(rateSnapshots)
    .where(
      and(
        eq(rateSnapshots.currency, "QIE"),
        gte(rateSnapshots.createdAt, new Date(Date.now() - REWARDS.priceWindowMinutes * 60_000)),
      ),
    );
  const median = row?.median ? Number(row.median) : null;
  return median && median > 0 ? Math.min(live, median) : live;
}
