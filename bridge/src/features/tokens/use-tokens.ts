"use client";

import { queryOptions, useQuery } from "@tanstack/react-query";

import type { Token } from "@/engine/tokens";

async function getTokens(q: string | null, signal: AbortSignal): Promise<Token[]> {
  const url = q ? `/api/tokens?q=${encodeURIComponent(q)}` : "/api/tokens";
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error("Token list is unavailable right now");
  return ((await response.json()) as { tokens: Token[] }).tokens;
}

export const popularTokensQuery = queryOptions({
  queryKey: ["tokens", "popular"],
  queryFn: ({ signal }) => getTokens(null, signal),
  staleTime: 10 * 60_000,
});

export function usePopularTokens() {
  return useQuery(popularTokensQuery);
}

/** Search beyond the popular list (names, symbols, contract addresses), debounced by the caller. */
export function useTokenSearch(q: string) {
  return useQuery({
    queryKey: ["tokens", "search", q],
    queryFn: ({ signal }) => getTokens(q, signal),
    enabled: q.trim().length >= 2,
    staleTime: 60_000,
  });
}
