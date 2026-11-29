"use client";

import { History } from "lucide-react";
import { useConnection } from "wagmi";

import { useActivity } from "./use-activity";

export default function ActivityLinkInner() {
  const { address } = useConnection();
  const { open } = useActivity(address);
  return (
    <a href="/activity" aria-label="Activity" className="hit-44 inline-flex items-center gap-1.5 rounded-full px-2 text-sm font-medium text-muted-foreground hover:text-foreground sm:gap-2 sm:px-3">
      <History aria-hidden className="size-[18px] sm:hidden" />
      <span className="max-sm:hidden">Activity</span>
      {open.length ? (
        <span className="inline-flex h-6 items-center gap-1.5 rounded-full bg-butter px-2 font-mono text-[11px] text-foreground">
          <span aria-hidden className="size-1.5 animate-pulse rounded-full bg-live" />
          {open.length}<span className="hidden md:inline"> in progress</span>
        </span>
      ) : null}
    </a>
  );
}
