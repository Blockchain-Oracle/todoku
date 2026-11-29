import "server-only";

import { formatEther, type Address } from "viem";

import { COPY } from "@/config/copy";
import { chainById } from "@/engine/chains";
import { BSC_CHAIN_ID, BSC_LANE, ETH_LANE, ETHEREUM_CHAIN_ID } from "@/engine/lanes";
import { composeRoute, LANE_INFO, type Leg, type LaneSnapshot, rankRoutes, type Route } from "@/engine/route";
import { isLanePair } from "@/engine/pairs";
import type { Token } from "@/engine/tokens";
import type { LaneId } from "@/engine/routers/types";
import { publicClient } from "@/server/chain/clients";
import { laneSnapshot, laneState } from "@/server/lanes";
import { prices } from "@/server/prices";
import { rateLimit } from "@/server/rate-limit";

import { originOf } from "./addresses";
import { gasPlan, sizeOf, sourceStep, wantsPermit } from "./gas";
import { roomyMinimum } from "./minimum";
import { quotePlan } from "./plan";
import { debridgeQuote, lifiQuote } from "./more-routers";
import { relayQuote, RouterError } from "./relay";

/**
 * Prices every route into QIE for one input: Relay to WQIE on each lane, composed with QIE's lane and ranked by the
 * QIE you keep. A quote with no wallet uses a placeholder address nobody owns (prices before connecting, Hashi's
 * pattern); it never reaches a signature.
 */

export const PLACEHOLDER_USER = "0x000000000000000000000000000000000000dEaD";
/** deBridge's compliance screen flags 0x…dEaD; prices before connecting use this neutral address instead. */
const PRICE_ONLY_USER = "0x1111111111111111111111111111111111111111";

const LANE_TARGETS: Record<LaneId, { chainId: number; wqie: string }> = {
  bsc: { chainId: BSC_CHAIN_ID, wqie: BSC_LANE.bscWqie },
  eth: { chainId: ETHEREUM_CHAIN_ID, wqie: ETH_LANE.ethWqie },
};

/** Relay's quote budget, shared by everyone on this server (keyless calls are limited per IP; an app key at 50/min). */
const RELAY_PER_MINUTE = 45;
const CACHE_MS = 10_000;
/** A router that can't quote is left out (the others stand); the reason goes to the log. */
const skip = (name: string) => (error: unknown) => {
  console.warn(`[quote] ${name}`, error instanceof Error ? error.message : error);
  return null;
};
/** deBridge charges a fixed fee (0.001 ETH on Base, 2026-11-29): offered from this size up. */
const DEBRIDGE_FROM_USD = 200;
/** Gas top-up: twice the burn's gas at today's price, never under $0.02 (Relay accepted $0.02 on 2026-11-29). */
const TOPUP_FLOOR_USD = 0.02;
const TOPUP_MARGIN = 2;

export interface QuoteInput {
  from: Token;
  to: Token;
  amount: string;
  user?: Address;
  /** Someone else gets what lands (every pair can: rule 1). On a Solana, Tron or TON destination, their address there. */
  recipient?: string;
  /** The sending wallet when the source is Solana, Tron or TON (the EVM `user` receives on BNB Chain). */
  origin?: string;
  /** null = Auto (Relay decides per route). */
  slippageBps: number | null;
}

/** A route that can't take this input, and why (shown as a dashed row; a minimum comes with its fix). */
export interface Unavailable {
  id: string;
  /** "via BNB Chain" */
  label: string;
  legs: Leg[];
  reason: "too-small" | "no-route";
  copy: string;
  /** too-small: the smallest input that works, in the token's units, rounded up with a little room. */
  minAmount: string | null;
}

export interface QuoteResult {
  routes: Route[];
  unavailable: Unavailable[];
  /** Why a router gave no route, one line each (graph copy). */
  notices: string[];
  lanes?: LaneSnapshot;
  quotedAt: number;
}

const cache = new Map<string, { at: number; value: QuoteResult }>();

async function topupUsd6(lane: LaneId, input: QuoteInput): Promise<number | null> {
  const chainId = LANE_TARGETS[lane].chainId;
  if (input.from.chainId === chainId) return null; // the user already pays gas on this chain
  const client = publicClient(chainId);
  const chain = chainById(chainId);
  const [gasPrice, balance, price] = await Promise.all([
    client.getGasPrice(),
    input.user ? client.getBalance({ address: input.user }) : Promise.resolve(0n),
    prices([chain.nativePriceKey]).then((p) => p[chain.nativePriceKey] ?? null),
  ]);
  const need = gasPrice * LANE_INFO[lane].burnGas;
  if (input.user && balance >= (need * 3n) / 2n) return null; // already holds enough gas for the burn
  if (price === null) return Math.round(TOPUP_FLOOR_USD * 1e6);
  const usd = Math.max(TOPUP_FLOOR_USD, Number(formatEther(need)) * price * TOPUP_MARGIN);
  return Math.round(usd * 1e6);
}

const laneLegs = (lane: LaneId, fromChainId: number): Leg[] => [
  { kind: "router", provider: "Relay", fromChainId, toChainId: LANE_INFO[lane].chainId },
  { kind: "lane-burn", provider: "QIE Bridge", fromChainId: LANE_INFO[lane].chainId, toChainId: 1990 },
];

export async function quoteRoutes(input: QuoteInput, signal: AbortSignal, ip: string | null = null): Promise<QuoteResult> {
  const key = JSON.stringify(input);
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.value;
  if (!rateLimit("router:relay", RELAY_PER_MINUTE, 60_000).ok) return { routes: [], unavailable: [], notices: [COPY.routerDown("Relay")], quotedAt: Date.now() };
  if (!isLanePair(input.to, input.from)) {
    const value = await quotePlan({ from: input.from, to: input.to, amount: BigInt(input.amount), user: input.user, recipient: input.recipient, origin: input.origin, placeholder: PLACEHOLDER_USER, slippageBps: input.slippageBps, ip }, signal);
    cache.set(key, { at: Date.now(), value });
    return value;
  }

  const [lanes, usePermit] = await Promise.all([laneState().then(laneSnapshot), wantsPermit(input.from, input.user).catch(() => false)]);
  const user = input.user ?? PLACEHOLDER_USER;
  const notices: string[] = [];
  const unavailable: Unavailable[] = [];
  const quotes = await Promise.all(
    (Object.keys(LANE_TARGETS) as LaneId[]).map(async (lane) => {
      try {
        return await relayQuote(
          {
            user,
            recipient: user,
            originChainId: input.from.chainId,
            originCurrency: input.from.address,
            destinationChainId: LANE_TARGETS[lane].chainId,
            destinationCurrency: LANE_TARGETS[lane].wqie,
            amount: input.amount,
            topupGasUsd6: await topupUsd6(lane, input),
            slippageBps: input.slippageBps,
            lane,
            usePermit,
            origin: originOf(input),
          },
          signal,
        );
      } catch (error) {
        if (error instanceof RouterError && error.minAmount) {
          const min = roomyMinimum(error.minAmount);
          unavailable.push({ id: `relay:${lane}`, label: `via ${LANE_INFO[lane].name}`, legs: laneLegs(lane, input.from.chainId), reason: "too-small", copy: COPY.belowMinShort(min), minAmount: min });
        } else if (error instanceof RouterError && error.status < 500) {
          // The dashed row says it; no second copy in the notes (bug B15).
          unavailable.push({ id: `relay:${lane}`, label: `via ${LANE_INFO[lane].name}`, legs: laneLegs(lane, input.from.chainId), reason: "no-route", copy: error.message, minAmount: null });
        } else console.warn(`[quote] relay ${lane}`, error instanceof Error ? error.message : error);
        return null;
      }
    }),
  );
  // More routers for the BNB Chain lane (revamp D5): deBridge from $200 (its fixed fee eats smaller transfers), LI.FI
  // when Relay has no route there. Each is a row of its own; a failure leaves the others.
  const usdIn = quotes.find((q) => q?.usdIn)?.usdIn ?? null;
  const bsc = { user: input.user ?? PRICE_ONLY_USER, priceOnly: !input.user, originChainId: input.from.chainId, originCurrency: input.from.address, destinationChainId: BSC_CHAIN_ID, destinationCurrency: BSC_LANE.bscWqie, amount: input.amount, slippageBps: input.slippageBps, lane: "bsc" as const };
  const evmSource = chainById(input.from.chainId).kind === "evm";
  const more = await Promise.all([
    evmSource && usdIn !== null && usdIn >= DEBRIDGE_FROM_USD ? debridgeQuote(bsc, signal).catch(skip("deBridge")) : null,
    evmSource && !quotes[0] ? lifiQuote(bsc, signal).catch(skip("LI.FI")) : null,
  ]);
  quotes.push(...more);

  const amount = BigInt(input.amount);
  const composed = await Promise.all(
    quotes
      .filter((q) => q !== null)
      .map(async (q) => {
        const route = composeRoute(q, lanes, sizeOf(input.from, amount));
        // Gas on every chain signed on: the source (approve + deposit, or a gasless signature), then the release.
        const plan = await gasPlan(
          [sourceStep(input.from, amount, q.steps, input.origin), { chainId: LANE_INFO[q.lane].chainId, units: LANE_INFO[q.lane].burnGas, covered: q.gasTopup ? "relay" : undefined, later: true }],
          { user: input.user, ip },
        );
        return { ...route, gas: plan.lines, conditions: [...route.conditions, ...plan.conditions] };
      }),
  );
  const routes = rankRoutes(composed);
  const value: QuoteResult = { routes, unavailable, notices: [...new Set(notices)], lanes, quotedAt: Date.now() };
  cache.set(key, { at: Date.now(), value });
  if (cache.size > 2_000) for (const [k, v] of cache) if (Date.now() - v.at > CACHE_MS) cache.delete(k);
  return value;
}
