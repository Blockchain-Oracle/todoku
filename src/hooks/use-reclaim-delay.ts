"use client";

import { useReadContract } from "wagmi";

import { todokuEscrowAbi } from "@/server/chain/abi/escrow";
import { appChain, escrowAddress } from "@/lib/network";

/** How long until a payer may take their money back themselves, read from the escrow (24 h live, 10 min on test). */
export function useReclaimDelay(): { seconds: number | null; label: string } {
  const { data } = useReadContract({
    address: escrowAddress ?? undefined,
    abi: todokuEscrowAbi,
    functionName: "RECLAIM_DELAY",
    chainId: appChain.id,
    query: { enabled: Boolean(escrowAddress), staleTime: Number.POSITIVE_INFINITY },
  });
  const seconds = typeof data === "bigint" ? Number(data) : null;
  return { seconds, label: seconds === null ? "24 hours" : durationLabel(seconds) };
}

export function durationLabel(seconds: number): string {
  if (seconds % 3600 === 0) {
    const h = seconds / 3600;
    return `${h} hour${h === 1 ? "" : "s"}`;
  }
  const m = Math.round(seconds / 60);
  return `${m} minute${m === 1 ? "" : "s"}`;
}
