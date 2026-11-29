"use client";

import { lazy, Suspense } from "react";

import { Skeleton } from "@/components/ui/skeleton";

import { WithWallet } from "./with-wallet";

/** Loaded only inside the wallet layer, so AppKit and wagmi never ship with the first paint. */
const ChipInner = lazy(() => import("./chip-inner"));

export function WalletChip() {
  const fallback = <Skeleton className="h-10 w-28 rounded-full" />;
  return (
    <WithWallet fallback={fallback}>
      <Suspense fallback={fallback}>
        <ChipInner />
      </Suspense>
    </WithWallet>
  );
}
