import "server-only";

import { getAddress } from "viem";

import { QIE_CONTRACTS } from "@/config/chain";
import { QUOTE } from "@/config/constants";
import { aggregatorAbi } from "@/lib/abi/qielend";
import { publicClient } from "@/server/chain/client";

/**
 * QIE's own oracle (AggregatorV3, QIE / USDT, 8 decimals) as the reference for every pay-with-QIE price. QIEDEX
 * sets what a payment costs; the oracle checks that QIEDEX isn't far off the market (a thin pool pushed for a
 * moment). The feed updates irregularly (hours apart; once 41 h, `context/03-defi-and-payments/qie-oracle.md`),
 * so the allowed gap widens as it ages and the check steps aside past `oracleIgnoreAfterSeconds`, instead of
 * shutting QIE checkout over an old number.
 */

export interface OraclePrice {
  usdPerQie: number;
  updatedAt: Date;
  ageSeconds: number;
}

const CACHE_MS = 60_000;
const globals = globalThis as unknown as { __todokuQieOracle?: { at: number; price: OraclePrice | null } };

/** The latest round, cached for a minute; null when the feed can't be read (not on this chain, RPC down). */
export async function qieOraclePrice(): Promise<OraclePrice | null> {
  const cached = globals.__todokuQieOracle;
  if (cached && Date.now() - cached.at < CACHE_MS) return withAge(cached.price);
  let price: OraclePrice | null = null;
  try {
    const round = await publicClient().readContract({
      address: getAddress(QIE_CONTRACTS.qieUsdtFeed),
      abi: aggregatorAbi,
      functionName: "latestRoundData",
    });
    const answer = Number(round[1]) / 1e8;
    const updatedAt = new Date(Number(round[3]) * 1000);
    if (answer > 0 && round[3] > 0n) price = { usdPerQie: answer, updatedAt, ageSeconds: 0 };
  } catch {
    price = null;
  }
  globals.__todokuQieOracle = { at: Date.now(), price };
  return withAge(price);
}

function withAge(price: OraclePrice | null): OraclePrice | null {
  if (!price) return null;
  return { ...price, ageSeconds: Math.max(0, Math.floor((Date.now() - price.updatedAt.getTime()) / 1000)) };
}

/** How far QIEDEX may stray from the oracle, in basis points, for an oracle this old; null = too old to judge by. */
export function divergenceLimitBps(ageSeconds: number): number | null {
  if (ageSeconds <= QUOTE.oracleFreshSeconds) return QUOTE.maxPriceDivergenceBps;
  if (ageSeconds <= QUOTE.oracleIgnoreAfterSeconds) return QUOTE.maxStaleDivergenceBps;
  return null;
}

export interface PriceCheck {
  dexUsdPerQie: number;
  oracle: OraclePrice | null;
  divergenceBps: number | null;
  limitBps: number | null;
  ok: boolean;
}

/**
 * Checks an exact-out QIEDEX quote (`qusdc` micro-units bought for `qieWei`) against the oracle. QUSDC is taken at
 * one dollar, the same parity the oracle's USDT quote assumes.
 */
export async function checkQiePrice(qusdc: bigint, qieWei: bigint): Promise<PriceCheck> {
  const dexUsdPerQie = Number(qusdc) / 1e6 / (Number(qieWei) / 1e18);
  const oracle = await qieOraclePrice();
  if (!oracle || !(dexUsdPerQie > 0)) return { dexUsdPerQie, oracle, divergenceBps: null, limitBps: null, ok: true };
  const divergenceBps = Math.round((Math.abs(dexUsdPerQie - oracle.usdPerQie) / oracle.usdPerQie) * 10_000);
  const limitBps = divergenceLimitBps(oracle.ageSeconds);
  return { dexUsdPerQie, oracle, divergenceBps, limitBps, ok: limitBps === null || divergenceBps <= limitBps };
}
