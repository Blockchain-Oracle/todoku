import "server-only";

import { formatEther, type Address } from "viem";

import { COPY } from "@/config/copy";
import { chainById } from "@/engine/chains";
import { BSC_CHAIN_ID, BSC_LANE, ETH_LANE, ETHEREUM_CHAIN_ID } from "@/engine/lanes";
import { composeRoute, LANE_INFO, type LaneSnapshot, rankRoutes, type Route } from "@/engine/route";
import type { LaneId } from "@/engine/routers/types";
import { publicClient } from "@/server/chain/clients";
import { laneState } from "@/server/lanes";
import { prices } from "@/server/prices";
import { rateLimit } from "@/server/rate-limit";

import { relayQuote, RouterError } from "./relay";

/**
 * Prices every route into QIE for one input: Relay to WQIE on each lane, composed with QIE's lane and ranked by the
 * QIE you keep. A quote with no wallet uses a placeholder address nobody owns (prices before connecting, Hashi's
 * pattern); it never reaches a signature.
 */

export const PLACEHOLDER_USER = "0x000000000000000000000000000000000000dEaD";

const LANE_TARGETS: Record<LaneId, { chainId: number; wqie: string }> = {
  bsc: { chainId: BSC_CHAIN_ID, wqie: BSC_LANE.bscWqie },
  eth: { chainId: ETHEREUM_CHAIN_ID, wqie: ETH_LANE.ethWqie },
};

/** Relay's quote budget, shared by everyone on this server (keyless calls are limited per IP; an app key at 50/min). */
const RELAY_PER_MINUTE = 45;
const CACHE_MS = 10_000;
/** Gas top-up: twice the burn's gas at today's price, never under $0.02 (Relay accepted $0.02 on 2026-11-29). */
const TOPUP_FLOOR_USD = 0.02;
const TOPUP_MARGIN = 2;

export interface QuoteInput {
  fromChainId: number;
  fromToken: string;
  amount: string;
  user?: Address;
  /** null = Auto (Relay decides per route). */
  slippageBps: number | null;
}

/** A lane with no route for this input, and why (shown as a dashed row; a minimum comes with its fix). */
export interface Unavailable {
  lane: LaneId;
  reason: "too-small" | "no-route";
  copy: string;
  /** too-small: the smallest input that works, in the token's units, rounded up with a little room. */
  minAmount: string | null;
}

/** Relay's minimum is "greater than" at this moment's prices: ask for 5% more, rounded up to 2 significant digits. */
export function roomyMinimum(raw: string): string {
  const n = Number(raw) * 1.05;
  if (!Number.isFinite(n) || n <= 0) return raw;
  const digits = Math.max(0, 1 - Math.floor(Math.log10(n)));
  const f = 10 ** digits;
  return (Math.ceil(n * f) / f).toFixed(digits);
}

export interface QuoteResult {
  routes: Route[];
  unavailable: Unavailable[];
  /** Why a router gave no route, one line each (graph copy). */
  notices: string[];
  lanes: LaneSnapshot;
  quotedAt: number;
}

const cache = new Map<string, { at: number; value: QuoteResult }>();

async function topupUsd6(lane: LaneId, input: QuoteInput): Promise<number | null> {
  const chainId = LANE_TARGETS[lane].chainId;
  if (input.fromChainId === chainId) return null; // the user already pays gas on this chain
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

function snapshot(state: Awaited<ReturnType<typeof laneState>>): LaneSnapshot {
  const n = (v: string | null) => (v === null ? null : Number(v));
  return {
    bsc: { paused: state.bsc.paused, feeBps: state.bsc.feeBps, reserveQie: n(state.bsc.reserveQie) },
    eth: { reserveQie: n(state.eth.reserveQie), inLeftQie: n(state.eth.inLeftQie), resetsInSeconds: state.eth.resetsInSeconds },
  };
}

export async function quoteRoutes(input: QuoteInput, signal: AbortSignal): Promise<QuoteResult> {
  const key = JSON.stringify(input);
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.value;

  const lanes = snapshot(await laneState());
  const user = input.user ?? PLACEHOLDER_USER;
  const notices: string[] = [];
  const unavailable: Unavailable[] = [];
  const quotes = await Promise.all(
    (Object.keys(LANE_TARGETS) as LaneId[]).map(async (lane) => {
      if (!rateLimit("router:relay", RELAY_PER_MINUTE, 60_000).ok) {
        notices.push(COPY.routerDown("Relay"));
        return null;
      }
      try {
        return await relayQuote(
          {
            user,
            recipient: user,
            originChainId: input.fromChainId,
            originCurrency: input.fromToken,
            destinationChainId: LANE_TARGETS[lane].chainId,
            destinationCurrency: LANE_TARGETS[lane].wqie,
            amount: input.amount,
            topupGasUsd6: await topupUsd6(lane, input),
            slippageBps: input.slippageBps,
            lane,
          },
          signal,
        );
      } catch (error) {
        if (error instanceof RouterError && error.minAmount) {
          const min = roomyMinimum(error.minAmount);
          unavailable.push({ lane, reason: "too-small", copy: COPY.belowMinShort(min), minAmount: min });
        } else if (error instanceof RouterError && error.status < 500) {
          unavailable.push({ lane, reason: "no-route", copy: error.message, minAmount: null });
          notices.push(error.message);
        } else console.warn(`[quote] relay ${lane}`, error instanceof Error ? error.message : error);
        return null;
      }
    }),
  );
  const routes = rankRoutes(quotes.filter((q) => q !== null).map((q) => composeRoute(q, lanes)));
  const value: QuoteResult = { routes, unavailable, notices: [...new Set(notices)], lanes, quotedAt: Date.now() };
  cache.set(key, { at: Date.now(), value });
  if (cache.size > 2_000) for (const [k, v] of cache) if (Date.now() - v.at > CACHE_MS) cache.delete(k);
  return value;
}
