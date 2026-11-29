import "server-only";

import { type Address, formatUnits } from "viem";

import { COPY } from "@/config/copy";
import { GAS, QIE_KEEP_WEI } from "@/config/gas";
import { QIE_CHAIN_ID } from "@/config/qie";
import { localBlock, type PlanLeg, planFor, withRecipient } from "@/engine/pairs";
import { type Condition, type Leg, POOL, rankRoutes, type Route, sizeFix } from "@/engine/route";
import { isNative, type Token } from "@/engine/tokens";
import { prices } from "@/server/prices";

import { signaturesFor } from "./approvals";
import { gasPlan, sizeOf } from "./gas";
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

export async function dexQuote(from: Token, to: Token, amount: bigint, slippageBps: number, signal: AbortSignal): Promise<DexQuote | { error: string }> {
  const url = new URL("/quote", QIEDEX_API);
  url.search = new URLSearchParams({ tokenIn: dexToken(from), tokenOut: dexToken(to), amountIn: amount.toString(), slippageBps: String(slippageBps) }).toString();
  const response = await fetch(url, { signal, cache: "no-store" });
  const body = (await response.json().catch(() => ({}))) as DexQuote & { error?: string };
  if (!response.ok || body.error) return { error: body.error ?? `QIEDEX answered ${response.status}` };
  return body;
}

const legView = (legs: PlanLeg[]): Leg[] =>
  legs.filter((l) => l.kind !== "send").map((l) => ({ kind: "router" as const, provider: l.kind === "dex" ? "QIEDEX" : "WQIE", fromChainId: QIE_CHAIN_ID, toChainId: QIE_CHAIN_ID }));

/**
 * QIEDEX's size bands (fidelity D12): above 1% of price impact the route warns; above 5% it refuses with the largest
 * amount that fits (impact grows about in step with size on these pools). The 1:1 stable bridge stays beside it.
 */
export function dexBands(impactPct: number, input: { from: Token; amount: bigint }): Condition[] {
  if (impactPct > POOL.refusePct) return [{ id: "too-large", copy: COPY.dexTooLarge(impactPct.toFixed(1)), blocks: true, fix: sizeFix(sizeOf(input.from, input.amount), POOL.refusePct / impactPct) }];
  if (impactPct > POOL.warnPct) return [{ id: "thin-pool", copy: COPY.thinPool(impactPct.toFixed(1)), blocks: false }];
  return [];
}

/** An ERC-20 approve before QIEDEX's router takes a token. */
const APPROVE_GAS = 46_000n;

export async function quoteLocal(input: { from: Token; to: Token; amount: bigint; user?: Address; recipient?: Address; slippageBps: number | null; ip: string | null }, signal: AbortSignal): Promise<QuoteResult> {
  const { from, to, amount } = input;
  const blocked = localBlock(from, to);
  const plain = planFor(from, to);
  // Sent to someone else: one more transfer on QIE after the swap (rule 1: every pair can pay another address).
  const legs = plain && input.recipient ? withRecipient(plain, to) : plain;
  if (blocked || !legs) {
    const unavailable: Unavailable[] = [{ id: "local", label: "on QIE", legs: [], reason: "no-route", copy: blocked ?? COPY.samePair, minAmount: null }];
    return { routes: [], unavailable, notices: [], quotedAt: Date.now() };
  }

  const conditions: Condition[] = [];
  const leg = legs[0];
  // One step on QIE: native QIE in keeps its fee back; any other token needs a little QIE (held, or Todoku covers it).
  const units = GAS.qie[leg.kind === "dex" ? "dex" : leg.kind === "unwrap" ? "unwrap" : "wrap"] + (leg.kind === "dex" && !isNative(from) ? APPROVE_GAS : 0n);
  const sendUnits = input.recipient ? GAS.qie.send : 0n;
  const gas = await gasPlan([isNative(from) ? { chainId: QIE_CHAIN_ID, units: units + sendUnits, nativeIn: amount } : { chainId: QIE_CHAIN_ID, units: units + sendUnits, spends: from.address }], { user: input.user, ip: input.ip });
  conditions.push(...gas.conditions);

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
      const copy = /liquidity|route/i.test(q.error) ? COPY.dexCantFill(q.error) : q.error;
      return { routes: [], unavailable: [{ id: "local:qiedex", label: "on QIEDEX", legs: legView(legs), reason: "no-route", copy, minAmount: null }], notices: [], quotedAt: Date.now() };
    }
    out = BigInt(q.amountOut);
    outMin = BigInt(q.minAmountOut);
    usdIn = q.tokenIn.priceUsd !== undefined ? Number(formatUnits(amount, from.decimals)) * q.tokenIn.priceUsd : null;
    usdOut = q.tokenOut.priceUsd !== undefined ? Number(formatUnits(out, to.decimals)) * q.tokenOut.priceUsd : null;
    impact = q.totalCostPct;
    poolCostUsd = usdIn !== null ? (usdIn * q.totalCostPct) / 100 : 0;
    conditions.push(...dexBands(q.priceImpactPct, { from, amount }));
    id = "local:qiedex";
  } else {
    const key = "coingecko:qie";
    const price = (await prices([key]).catch(() => ({}) as Record<string, number>))[key];
    usdIn = price === undefined ? null : Number(formatUnits(amount, 18)) * price;
    usdOut = usdIn;
    id = `local:${leg.kind}`;
  }

  // A native coin forwarded to someone keeps that send's fee back: they get a little less (the card shows that).
  if (input.recipient && isNative(to)) {
    out = out > QIE_KEEP_WEI ? out - QIE_KEEP_WEI : 0n;
    outMin = outMin > QIE_KEEP_WEI ? outMin - QIE_KEEP_WEI : 0n;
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
      { label: "Network fee on QIE", usd: gas.lines[0]?.usd ?? 0 },
      { label: "Todoku fee", usd: 0 },
    ],
    totalImpactPct: impact,
    swapImpactPct: impact,
    etaSeconds: 6,
    signatures: await signaturesFor(legs, legs.map(() => amount), null, input.user),
    steps: [],
    requestId: null,
    gasTopup: null,
    conditions,
    gas: gas.lines,
    tags: [],
  };
  return { routes: rankRoutes([route]), unavailable: [], notices: [], quotedAt: Date.now() };
}
