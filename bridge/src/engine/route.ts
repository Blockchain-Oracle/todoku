import { formatUnits } from "viem";

import { COPY } from "@/config/copy";

import type { Condition, GasLine } from "./graph";
import { BSC_CHAIN_ID, BSC_LANE, ETH_LANE, ETHEREUM_CHAIN_ID } from "./lanes";
import type { PlanLeg } from "./pairs";
import type { LaneId, RouterId, RouterQuote, RouterStep } from "./routers/types";
import { QIE_FAMILY, type Token } from "./tokens";

/**
 * A route into QIE = a router leg (any token → WQIE at the user's own address on BNB Chain or Ethereum) + QIE's lane
 * (the user signs burn; native QIE lands at the same address). Costs, warnings and refusals come from the
 * availability graph (context/bridge/fidelity/graph.md) with one wording (src/config/copy.ts).
 */

export interface LaneSnapshot {
  bsc: { paused: boolean | null; feeBps: number | null; reserveQie: number | null };
  eth: { reserveQie: number | null; inLeftQie: number | null; outLeftQie?: number | null; resetsInSeconds: number | null };
}

export type { Condition } from "./graph";

export interface Leg {
  kind: "router" | "lane-burn";
  provider: string;
  fromChainId: number;
  toChainId: number;
}

export interface Route {
  id: string;
  /** "lane": anything → native QIE (Relay → WQIE → burn → release, server-watched). "plan": every other QIE bridge route. */
  kind: "lane" | "plan";
  /** What lands. qieOut / qieOutMin are in this token's units (18 decimals for QIE). */
  to: Token;
  /** Where QIE's bridge step is signed ("via BNB Chain"). */
  viaChainId: number;
  /** The legs of a "plan" route, in order (null for "lane"). */
  plan: PlanLeg[] | null;
  router: RouterId;
  lane: LaneId;
  legs: Leg[];
  /** Native QIE that lands on QIE (18 decimals), expected and at least. */
  qieOut: bigint;
  qieOutMin: bigint;
  usdIn: number | null;
  /** What lands, in USD, after QIE's lane fee. */
  usdOut: number | null;
  costs: { label: string; usd: number }[];
  totalImpactPct: number | null;
  swapImpactPct: number | null;
  etaSeconds: number;
  /** User signatures: the router's steps on the source chain, then the burn. */
  signatures: number;
  steps: RouterStep[];
  requestId: string | null;
  gasTopup: RouterQuote["gasTopup"];
  conditions: Condition[];
  /** How the network fee is paid on every chain the person signs on, in signing order. */
  gas: GasLine[];
  tags: ("best" | "fastest")[];
}

/** Each router's name as people read it (route rows, review, tracker). */
export const ROUTER_NAME: Record<RouterId, string> = { relay: "Relay", lifi: "LI.FI", debridge: "deBridge" };

export const LANE_INFO = {
  bsc: { chainId: BSC_CHAIN_ID, name: "BNB Chain", medianSeconds: BSC_LANE.medianSeconds, burnGas: 52_000n },
  eth: { chainId: ETHEREUM_CHAIN_ID, name: "Ethereum", medianSeconds: ETH_LANE.medianSeconds, burnGas: 65_000n },
} as const;

/** Swap impact (pool depth, research 04): worse than 1% warns, worse than 5% refuses. */
export const POOL = { warnPct: 1, refusePct: 5 } as const;
/** The Ethereum lane is chosen only with 10% headroom under today's shared allowance, and at most 5,000 QIE a transfer (QIE's own UI cap). */
export const ETH_LANE_MARGIN = 1.1;
export const ETH_LANE_MAX_PER_TX = 5_000;

function laneFeeBps(lane: LaneId, lanes: LaneSnapshot): number {
  return lane === "eth" ? ETH_LANE.feeBps : (lanes.bsc.feeBps ?? 0);
}

export function formatDuration(seconds: number): string {
  if (seconds < 90) return `${Math.max(1, Math.round(seconds))} s`;
  if (seconds < 5_400) return `${Math.round(seconds / 60)} min`;
  return `${Math.round(seconds / 3_600)} h`;
}

/** What the person typed, so a size refusal can offer the largest amount that fits ("Use 1,240 USDC"). */
export interface InputSize {
  amount: number;
  decimals: number;
  symbol: string;
}

/** The input scaled by `ratio`, rounded down with 2% room so it fits (a size fix never overshoots). */
export function fitAmount(input: InputSize, ratio: number): string | null {
  if (!(ratio > 0 && ratio < 1) || !(input.amount > 0)) return null;
  const value = input.amount * ratio * 0.98;
  const digits = value >= 100 ? 0 : value >= 1 ? 2 : Math.min(input.decimals, 6);
  const factor = 10 ** digits;
  const text = String(Math.floor(value * factor) / factor);
  return Number(text) > 0 ? text : null;
}

export function sizeFix(input: InputSize | undefined, ratio: number): Condition["fix"] {
  const amount = input ? fitAmount(input, ratio) : null;
  return amount && input ? { kind: "amount", label: `Use ${amount} ${input.symbol}`, amount } : undefined;
}

export function conditionsFor(quote: RouterQuote, qieOut: number, lanes: LaneSnapshot, input?: InputSize): Condition[] {
  const out: Condition[] = [];
  if (quote.lane === "bsc") {
    if (lanes.bsc.paused) out.push({ id: "lane-paused", copy: COPY.lanePaused("BNB Chain"), blocks: true });
    if (lanes.bsc.reserveQie !== null && qieOut > lanes.bsc.reserveQie)
      out.push({ id: "lane-reserve", copy: COPY.laneReserve(Math.floor(lanes.bsc.reserveQie).toLocaleString("en")), blocks: true, fix: sizeFix(input, lanes.bsc.reserveQie / qieOut) });
  } else {
    if (lanes.eth.reserveQie !== null && qieOut > lanes.eth.reserveQie)
      out.push({ id: "lane-reserve", copy: COPY.laneReserve(Math.floor(lanes.eth.reserveQie).toLocaleString("en")), blocks: true, fix: sizeFix(input, lanes.eth.reserveQie / qieOut) });
    const left = lanes.eth.inLeftQie;
    if (qieOut > ETH_LANE_MAX_PER_TX)
      out.push({ id: "eth-cap", copy: COPY.ethPerTx(ETH_LANE_MAX_PER_TX.toLocaleString("en")), blocks: true, fix: sizeFix(input, ETH_LANE_MAX_PER_TX / qieOut) });
    else if (left !== null && qieOut * ETH_LANE_MARGIN > left)
      out.push({
        id: "eth-cap",
        copy: COPY.ethCap(Math.floor(left).toLocaleString("en"), formatDuration(lanes.eth.resetsInSeconds || 86_400)),
        blocks: true,
        fix: sizeFix(input, left / ETH_LANE_MARGIN / qieOut),
      });
  }
  const impact = quote.swapImpactPct === null ? null : -quote.swapImpactPct;
  if (impact !== null && impact > POOL.refusePct) {
    // Price impact grows about in step with size on these pools, so the largest size under the refusal line is roughly:
    const maxUsd = quote.usdIn ? Math.floor((quote.usdIn * POOL.refusePct) / impact / 10) * 10 : null;
    out.push({ id: "too-large", copy: COPY.tooLarge(maxUsd ? `$${maxUsd.toLocaleString("en")}` : "a smaller amount"), blocks: true, fix: sizeFix(input, POOL.refusePct / impact) });
  }
  else if (impact !== null && impact > POOL.warnPct) out.push({ id: "thin-pool", copy: COPY.thinPool(impact.toFixed(1)), blocks: false });
  return out;
}

export function composeRoute(quote: RouterQuote, lanes: LaneSnapshot, input?: InputSize): Route {
  const lane = LANE_INFO[quote.lane];
  const feeBps = BigInt(laneFeeBps(quote.lane, lanes));
  const afterFee = (x: bigint) => x - (x * feeBps) / 10_000n;
  const qieOut = afterFee(quote.amountOut);
  const qieOutMin = afterFee(quote.amountOutMin);
  const qieOutNumber = Number(formatUnits(qieOut, 18));
  const usdOut = quote.usdOut ?? 0;
  const swapUsd = quote.swapImpactPct !== null && quote.usdIn !== null ? Math.max(0, (-quote.swapImpactPct / 100) * quote.usdIn) : 0;
  const costs = [
    { label: `${ROUTER_NAME[quote.router]} fee`, usd: quote.fees.relayerUsd + quote.fees.appUsd },
    { label: "Network fee on the source chain", usd: quote.fees.gasUsd },
    { label: "Pool price", usd: swapUsd },
    ...(quote.gasTopup ? [{ label: `${lane.name} gas for your burn`, usd: quote.gasTopup.usd }] : []),
    { label: `QIE Bridge fee (${Number(feeBps) / 100}%)`, usd: (usdOut * Number(feeBps)) / 10_000 },
    { label: "Todoku fee", usd: 0 },
  ];
  const sourceChainId = quote.steps[0]?.chainId ?? 0;
  const sourceSignatures = quote.steps.length;
  return {
    id: `${quote.router}:${quote.lane}`,
    kind: "lane",
    to: QIE_FAMILY[0],
    viaChainId: lane.chainId,
    plan: null,
    router: quote.router,
    lane: quote.lane,
    legs: [
      { kind: "router", provider: ROUTER_NAME[quote.router], fromChainId: sourceChainId, toChainId: lane.chainId },
      { kind: "lane-burn", provider: "QIE Bridge", fromChainId: lane.chainId, toChainId: 1990 },
    ],
    qieOut,
    qieOutMin,
    usdIn: quote.usdIn,
    usdOut: quote.usdOut === null ? null : quote.usdOut * (1 - Number(feeBps) / 10_000),
    costs,
    totalImpactPct: quote.totalImpactPct,
    swapImpactPct: quote.swapImpactPct,
    etaSeconds: quote.etaSeconds + lane.medianSeconds,
    signatures: sourceSignatures + 1,
    steps: quote.steps,
    requestId: quote.requestId,
    gasTopup: quote.gasTopup,
    conditions: conditionsFor(quote, qieOutNumber, lanes, input),
    gas: [],
    tags: [],
  };
}

/** By QIE kept; "Fastest" only when it's a different route (Hashi lib/engine/rank.ts). Blocked routes sink. */
export function rankRoutes(routes: Route[]): Route[] {
  const open = routes.filter((r) => !r.conditions.some((c) => c.blocks)).sort((a, b) => (b.qieOut > a.qieOut ? 1 : b.qieOut < a.qieOut ? -1 : a.etaSeconds - b.etaSeconds));
  const blocked = routes.filter((r) => r.conditions.some((c) => c.blocks));
  const ranked = [...open, ...blocked].map((r) => ({ ...r, tags: [] as Route["tags"] }));
  if (open.length) {
    ranked[0].tags.push("best");
    const fastest = [...open].sort((a, b) => a.etaSeconds - b.etaSeconds)[0];
    if (fastest.id !== ranked[0].id) ranked.find((r) => r.id === fastest.id)?.tags.push("fastest");
  }
  return ranked;
}
