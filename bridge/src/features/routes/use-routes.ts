"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";

import type { Route } from "@/engine/route";
import type { Token } from "@/engine/tokens";

import type { UnavailableRoute } from "./route-row";

const pick = (t: Token) => ({ chainId: t.chainId, address: t.address, symbol: t.symbol, name: t.name, decimals: t.decimals, ...(t.logo ? { logo: t.logo } : {}) });

/** Amounts come back as decimal strings (bigint-safe JSON); restore them. */
function reviveRoute(r: Route): Route {
  return { ...r, qieOut: BigInt(r.qieOut as unknown as string), qieOutMin: BigInt(r.qieOutMin as unknown as string), gasTopup: r.gasTopup ? { ...r.gasTopup, amount: BigInt(r.gasTopup.amount as unknown as string) } : null };
}

export interface RoutesInput {
  from: Token;
  to: Token;
  amount: bigint;
  user?: string;
  /** Someone else gets what lands (non-lane pairs quote the send, or Relay pays them directly). */
  recipient?: string | null;
  /** The sending wallet on a Solana, Tron or TON source. */
  origin?: string;
  /** null = Auto (Relay sets it per route). */
  slippageBps: number | null;
}

interface RoutesResponse {
  routes: Route[];
  unavailable: UnavailableRoute[];
  notices: string[];
  quotedAt: number;
}

/**
 * The quote loop (Hashi 05 §3, Uniswap 06 §4): one request per settled input (the caller debounces), fresh for 10 s,
 * refreshed every 30 s while the tab is visible, cancelled when the input changes, and the last answer stays on
 * screen (dimmed) while a new one loads.
 */
export function useRoutes(input: RoutesInput | null) {
  return useQuery({
    queryKey: ["routes", input?.from.chainId, input?.from.address.toLowerCase(), input?.to.chainId, input?.to.address.toLowerCase(), input?.amount.toString(), input?.user?.toLowerCase(), input?.recipient?.toLowerCase(), input?.origin, input?.slippageBps],
    enabled: Boolean(input && input.amount > 0n),
    placeholderData: keepPreviousData,
    staleTime: 10_000,
    refetchInterval: () => (typeof document !== "undefined" && document.visibilityState === "visible" ? 30_000 : false),
    retry: 1,
    queryFn: async ({ signal }): Promise<RoutesResponse> => {
      const response = await fetch("/api/quote", {
        method: "POST",
        signal,
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ from: pick(input!.from), to: pick(input!.to), amount: input!.amount.toString(), user: input!.user, recipient: input!.recipient ?? undefined, origin: input!.origin, slippageBps: input!.slippageBps }),
      });
      const body = (await response.json()) as RoutesResponse & { error?: string };
      if (!response.ok) throw new Error(body.error ?? "Routes are unavailable right now");
      return { ...body, unavailable: body.unavailable ?? [], routes: body.routes.map(reviveRoute) };
    },
  });
}
