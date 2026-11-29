import { queryOptions } from "@tanstack/react-query";

import type { TrialStatus } from "@/server/trial";
import type { Holdings } from "@/server/wallet/holdings";

/** Every official QIE token this address holds, valued (GET /api/wallet/[address]). */
export const walletQuery = (address: string | undefined) =>
  queryOptions({
    queryKey: ["wallet", address?.toLowerCase() ?? null],
    queryFn: async (): Promise<Holdings> => {
      const response = await fetch(`/api/wallet/${address}`, { cache: "no-store" });
      if (!response.ok) throw new Error("wallet_unavailable");
      return ((await response.json()) as { holdings: Holdings }).holdings;
    },
    staleTime: 15_000,
    refetchInterval: 30_000,
  });

/** The free first bill: open, and used by this person? (GET /api/trial) */
export const trialQuery = () =>
  queryOptions({
    queryKey: ["trial"],
    queryFn: async (): Promise<TrialStatus> => {
      const response = await fetch("/api/trial", { cache: "no-store" });
      if (!response.ok) throw new Error("trial_unavailable");
      return ((await response.json()) as { trial: TrialStatus }).trial;
    },
    staleTime: 30_000,
  });
