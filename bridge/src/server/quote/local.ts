import "server-only";

import { type Address, formatUnits, parseEther } from "viem";

import { QIE_CHAIN_ID } from "@/config/qie";
import { localBlock, type PlanLeg, planFor } from "@/engine/pairs";
import { type Condition, type Leg, rankRoutes, type Route } from "@/engine/route";
import { isNative, type Token } from "@/engine/tokens";
import { publicClient } from "@/server/chain/clients";
import { prices } from "@/server/prices";

import type { QuoteResult, Unavailable } from "./index";

/**
 * Swaps on QIE itself, both sides QIE-side: QIE ↔ WQIE through WQIE's own deposit/withdraw (1:1), everything else
 * through QIEDEX (its public Swap API prices it from the pools on chain; context/03-defi-and-payments/qiedex.md §4).
 * One signature on QIE, plus an approval when the token in isn't native QIE.
 */

const QIEDEX_API = "https://api.dex.qie.digital";
const SLIPPAGE_BPS = 100;

/** QIEDEX names native QIE "QIE"; every other token by its address. */
export const dexToken = (t: Token) => (isNative(t) ? "QIE" : t.address);

interface DexQuote {
  amountOut: string;
  minAmountOut: string;
  priceImpactPct: number;
  totalCostPct: number;
  pathSymbols: string[];
  tokenIn: { priceUsd?: number };
  tokenOut: { priceUsd?: number };
}

async function dexQuote(from: Token, to: Token, amount: bigint, slippageBps: number, signal: AbortSignal): Promise<DexQuote | { error: string }> {
  const url = new URL("/quote", QIEDEX_API);
  url.search = new URLSearchParams({ tokenIn: dexToken(from), tokenOut: dexToken(to), amountIn: amount.toString(), slippageBps: String(slippageBps) }).toString();
  const response = await fetch(url, { signal, cache: "no-store" });
  const body = (await response.json().catch(() => ({}))) as DexQuote & { error?: string };
  if (!response.ok || body.error) return { error: body.error ?? `QIEDEX answered ${response.status}` };
  return body;
}

const legView = (legs: PlanLeg[]): Leg[] =>
  legs.map((l) => ({ kind: "router" as const, provider: l.kind === "dex" ? "QIEDEX" : "WQIE", fromChainId: QIE_CHAIN_ID, toChainId: QIE_CHAIN_ID }));

export async function quoteLocal(input: { from: Token; to: Token; amount: bigint; user?: Address; slippageBps: number | null }, signal: AbortSignal): Promise<QuoteResult> {
  const { from, to, amount } = input;
  const blocked = localBlock(from, to);
  const legs = planFor(from, to);
  if (blocked || !legs) {
    const unavailable: Unavailable[] = [{ id: "local", label: "on QIE", legs: [], reason: "no-route", copy: blocked ?? "Pick two different tokens", minAmount: null }];
    return { routes: [], unavailable, notices: [blocked ?? "Pick two different tokens"], quotedAt: Date.now() };
  }

  const conditions: Condition[] = [];
  if (input.user && !isNative(from)) {
    const qie = await publicClient(QIE_CHAIN_ID).getBalance({ address: input.user }).catch(() => null);
    if (qie !== null && qie < parseEther("0.001")) conditions.push({ id: "qie-gas", copy: "You need a little QIE on QIE for this step's gas (0.001 QIE is plenty)", blocks: true });
  }

  const leg = legs[0];
  let out = amount;
  let outMin = amount;
  let usdIn: number | null = null;
  let usdOut: number | null = null;
  let impact: number | null = null;
  let poolCostUsd = 0;
  let id: string;

  if (leg.kind === "dex") {
    const q = await dexQuote(from, to, amount, input.slippageBps ?? SLIPPAGE_BPS, signal);
    if ("error" in q) {
      const copy = /liquidity|route/i.test(q.error) ? `QIEDEX can't fill this right now: ${q.error}` : q.error;
      return { routes: [], unavailable: [{ id: "local:qiedex", label: "on QIEDEX", legs: legView(legs), reason: "no-route", copy, minAmount: null }], notices: [copy], quotedAt: Date.now() };
    }
    out = BigInt(q.amountOut);
    outMin = BigInt(q.minAmountOut);
    usdIn = q.tokenIn.priceUsd !== undefined ? Number(formatUnits(amount, from.decimals)) * q.tokenIn.priceUsd : null;
    usdOut = q.tokenOut.priceUsd !== undefined ? Number(formatUnits(out, to.decimals)) * q.tokenOut.priceUsd : null;
    impact = q.totalCostPct;
    poolCostUsd = usdIn !== null ? (usdIn * q.totalCostPct) / 100 : 0;
    if (q.totalCostPct > 5) conditions.push({ id: "thin-pool", copy: `QIEDEX's pool is thin for this size: ${q.totalCostPct.toFixed(1)}% goes to the pool`, blocks: q.totalCostPct > 15 });
    id = "local:qiedex";
  } else {
    const key = "coingecko:qie";
    const price = (await prices([key]).catch(() => ({}) as Record<string, number>))[key];
    usdIn = price === undefined ? null : Number(formatUnits(amount, 18)) * price;
    usdOut = usdIn;
    id = `local:${leg.kind}`;
  }

  const route: Route = {
    id,
    kind: "plan",
    to,
    viaChainId: QIE_CHAIN_ID,
    plan: legs,
    router: "relay",
    lane: "bsc",
    legs: legView(legs),
    qieOut: out,
    qieOutMin: outMin,
    usdIn,
    usdOut,
    costs: [
      ...(leg.kind === "dex" ? [{ label: "QIEDEX pool (0.3% fee and price impact)", usd: poolCostUsd }] : []),
      { label: "Network fee on QIE", usd: 0 },
      { label: "Todoku fee", usd: 0 },
    ],
    totalImpactPct: impact,
    swapImpactPct: impact,
    etaSeconds: 6,
    signatures: isNative(from) ? 1 : leg.kind === "unwrap" ? 1 : 2,
    steps: [],
    requestId: null,
    gasTopup: null,
    conditions,
    tags: [],
  };
  return { routes: rankRoutes([route]), unavailable: [], notices: [], quotedAt: Date.now() };
}
