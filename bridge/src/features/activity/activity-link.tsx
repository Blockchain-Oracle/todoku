"use client";

import { lazy, Suspense } from "react";

import { WithWallet } from "@/features/wallets/with-wallet";

const ActivityLinkInner = lazy(() => import("./activity-link-inner"));

function Plain() {
  return (
    <a href="/activity" className="hit-44 inline-flex items-center rounded-full px-3 text-sm font-medium text-muted-foreground hover:text-foreground">
      Activity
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
