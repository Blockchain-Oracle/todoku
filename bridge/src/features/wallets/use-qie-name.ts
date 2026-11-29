"use client";

import { useQuery } from "@tanstack/react-query";

/** The wallet's .qie name, if it has one (QIE ID public API through our cached proxy). */
export function useQieName(address: string | undefined) {
  return useQuery({
    queryKey: ["qie-id", address?.toLowerCase()],
    queryFn: async ({ signal }) => {
      const response = await fetch(`/api/qie-id?address=${address}`, { signal });
      if (!response.ok) return null;
      return ((await response.json()) as { name: string | null }).name;
    },
    enabled: Boolean(address),
    staleTime: 10 * 60_000,
  }).data;
}
