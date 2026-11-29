import "server-only";

import { serverEnv } from "@/config/env";
import { parseRelayQuote } from "@/engine/routers/relay";
import type { LaneId, RouterQuote } from "@/engine/routers/types";

/**
 * Relay quote call. With RELAY_API_KEY: /quote/v3 (x-api-key). Without: the keyless /quote, which Relay retires on
 * 2027-02-23 (context/bridge/02 fact 5). The browser never calls Relay directly.
 */

const BASE = "https://api.relay.link";

export interface RelayQuoteInput {
  user: string;
  recipient: string;
  originChainId: number;
  originCurrency: string;
  destinationChainId: number;
  destinationCurrency: string;
  amount: string;
  /** USD × 1e6 of native gas delivered with the fill (09 §1), or null for none. */
  topupGasUsd6: number | null;
  slippageBps: number | null;
  lane: LaneId;
}

export class RouterError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string | null = null,
    /** For AMOUNT_TOO_LOW: the smallest input Relay takes, in the token's own units ("0.08756"). */
    readonly minAmount: string | null = null,
  ) {
    super(message);
  }
}

/** "…Amount must be greater than 0.08756 USDC (~$0.09)" → "0.08756" (Relay's AMOUNT_TOO_LOW wording, seen 2026-11-29). */
export function parseMinimum(message: string): string | null {
  return /greater than\s+([\d.]+)/i.exec(message)?.[1] ?? null;
}

export async function relayQuote(input: RelayQuoteInput, signal: AbortSignal): Promise<RouterQuote> {
  const key = serverEnv().RELAY_API_KEY;
  const body: Record<string, unknown> = {
    user: input.user,
    recipient: input.recipient,
    // A refund lands where the money came from, never on the lane chain (critique #5).
    refundTo: input.user,
    refundOnOrigin: true,
    originChainId: input.originChainId,
    destinationChainId: input.destinationChainId,
    originCurrency: input.originCurrency,
    destinationCurrency: input.destinationCurrency,
    amount: input.amount,
    tradeType: "EXACT_INPUT",
  };
  // Auto (null): Relay sets the slippage per route; otherwise the user's own ceiling.
  if (input.slippageBps !== null) body.slippageTolerance = String(input.slippageBps);
  if (input.topupGasUsd6) {
    body.topupGas = true;
    body.topupGasAmount = String(input.topupGasUsd6);
  }
  const response = await fetch(`${BASE}${key ? "/quote/v3" : "/quote"}`, {
    method: "POST",
    headers: { "content-type": "application/json", ...(key ? { "x-api-key": key } : {}) },
    body: JSON.stringify(body),
    signal,
    cache: "no-store",
  });
  const json: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const body = json as { message?: string; errorCode?: string } | null;
    const message = body?.message ?? `Relay answered ${response.status}`;
    const code = body?.errorCode ?? null;
    throw new RouterError(message, response.status, code, code === "AMOUNT_TOO_LOW" || /too (low|small)/i.test(message) ? parseMinimum(message) : null);
  }
  return parseRelayQuote(json, input.lane);
}
