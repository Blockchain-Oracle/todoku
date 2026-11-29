"use client";

import { lazy, Suspense } from "react";

import { Skeleton } from "@/components/ui/skeleton";
import { WithWallet } from "@/features/wallets/with-wallet";

const ActivityListInner = lazy(() => import("./activity-list-inner"));

function ListSkeleton() {
  return (
    <div className="flex flex-col gap-2">
      {[0, 1, 2].map((i) => (
        <Skeleton key={i} className="h-[4.5rem] rounded-[22px]" />
      ))}
    </div>
  );
}

export function ActivityList() {
  return (
    <WithWallet fallback={<ListSkeleton />}>
      <Suspense fallback={<ListSkeleton />}>
        <ActivityListInner />
      </Suspense>
    </WithWallet>
  );
}
