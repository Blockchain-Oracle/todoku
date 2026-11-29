"use client";

import { lazy, Suspense } from "react";

import { Skeleton } from "@/components/ui/skeleton";
import { WithWallet } from "@/features/wallets/with-wallet";

/** The card needs wallet state, so it loads inside the wallet layer, after first paint; its skeleton holds the space. */
const CardInner = lazy(() => import("./card-inner"));

function CardSkeleton() {
  return (
    <div className="w-full max-w-[30rem] rounded-[28px] border border-border bg-card p-2">
      <Skeleton className="h-[9.5rem] rounded-[22px]" />
      <Skeleton className="mt-1.5 h-[9.5rem] rounded-[22px]" />
      <Skeleton className="mt-2 h-14 rounded-[22px]" />
    </div>
  );
}

export function BridgeCard() {
  return (
    <WithWallet fallback={<CardSkeleton />}>
      <Suspense fallback={<CardSkeleton />}>
        <CardInner />
      </Suspense>
    </WithWallet>
  );
}
