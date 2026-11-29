"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";

import type { Route } from "@/engine/route";

import type { UnavailableRoute } from "./route-row";

/** Amounts come back as decimal strings (bigint-safe JSON); restore them. */
function reviveRoute(r: Route): Route {
  return { ...r, qieOut: BigInt(r.qieOut as unknown as string), qieOutMin: BigInt(r.qieOutMin as unknown as string), gasTopup: r.gasTopup ? { ...r.gasTopup, amount: BigInt(r.gasTopup.amount as unknown as string) } : null };
}

export interface RoutesInput {
  fromChainId: number;
  fromToken: string;
  amount: bigint;
  user?: string;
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
    queryKey: ["routes", input?.fromChainId, input?.fromToken.toLowerCase(), input?.amount.toString(), input?.user?.toLowerCase(), input?.slippageBps],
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
        body: JSON.stringify({ fromChainId: input!.fromChainId, fromToken: input!.fromToken, amount: input!.amount.toString(), user: input!.user, slippageBps: input!.slippageBps }),
      });
      const body = (await response.json()) as RoutesResponse & { error?: string };
      if (!response.ok) throw new Error(body.error ?? "Routes are unavailable right now");
      return { ...body, unavailable: body.unavailable ?? [], routes: body.routes.map(reviveRoute) };
    },
  });
}
