"use client";

import { useQuery } from "@tanstack/react-query";

import type { Token } from "@/engine/tokens";

import { priceKey } from "./use-holdings";

/** One token's USD price (DefiLlama through our /api/prices), whether or not the wallet holds it. */
export function useTokenPrice(token: Token | null): number | null {
  const key = token ? priceKey(token) : null;
  const query = useQuery({
    queryKey: ["price", key],
    enabled: Boolean(key),
    staleTime: 60_000,
    refetchInterval: 60_000,
    queryFn: async ({ signal }): Promise<number | null> => {
      const response = await fetch("/api/prices", { method: "POST", body: JSON.stringify({ keys: [key] }), signal, headers: { "content-type": "application/json" } });
      if (!response.ok) return null;
      const prices = ((await response.json()) as { prices: Record<string, number> }).prices;
      return prices[key!] ?? null;
    },
  });
  return query.data ?? null;
}
