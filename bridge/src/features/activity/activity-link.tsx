"use client";

import { History } from "lucide-react";
import { lazy, Suspense } from "react";

import { WithWallet } from "@/features/wallets/with-wallet";

const ActivityLinkInner = lazy(() => import("./activity-link-inner"));

function Plain() {
  return (
    <a href="/activity" aria-label="Activity" className="hit-44 inline-flex items-center rounded-full px-2 text-sm font-medium text-muted-foreground hover:text-foreground sm:px-3">
      <History aria-hidden className="size-[18px] sm:hidden" />
      <span className="max-sm:hidden">Activity</span>
    </a>
  );
}

/** The header's Activity link; once the wallet layer is up it carries the "1 in progress" pill (Hashi's nav badge). */
export function ActivityLink() {
  return (
    <WithWallet fallback={<Plain />}>
      <Suspense fallback={<Plain />}>
        <ActivityLinkInner />
      </Suspense>
    </WithWallet>
  );
}
