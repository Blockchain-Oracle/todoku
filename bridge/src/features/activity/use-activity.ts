"use client";

import { useQuery } from "@tanstack/react-query";

import { api, isOpen, type ServerTransfer } from "@/features/flow/api";

/**
 * A wallet's transfers from the server's record (rule 3: one record on every surface), so Activity, the header pill
 * and Continue work in any browser, not only the one that started the transfer. Polls faster while one is moving.
 */
export function useActivity(address: string | undefined) {
  const query = useQuery({
    queryKey: ["activity", address?.toLowerCase()],
    enabled: Boolean(address),
    queryFn: () => api.list(address!),
    refetchInterval: (q) => {
      if (typeof document !== "undefined" && document.visibilityState !== "visible") return false;
      return (q.state.data as ServerTransfer[] | undefined)?.some(isOpen) ? 8_000 : 60_000;
    },
    staleTime: 5_000,
  });
  const transfers = query.data ?? [];
  const open = transfers.filter(isOpen);
  // A failed read is its own state (bug B20): never shown as "no transfers yet".
  return { transfers, open, loading: query.isPending && Boolean(address), error: query.isError && !query.data, refetch: query.refetch };
}
