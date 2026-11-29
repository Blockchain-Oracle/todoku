"use client";

import { useConnection } from "wagmi";

import { useActivity } from "./use-activity";

export default function ActivityLinkInner() {
  const { address } = useConnection();
  const { open } = useActivity(address);
  return (
    <a href="/activity" className="hit-44 inline-flex items-center gap-2 rounded-full px-3 text-sm font-medium text-muted-foreground hover:text-foreground">
      Activity
      {open.length ? (
        <span className="inline-flex h-6 items-center gap-1.5 rounded-full bg-butter px-2 font-mono text-[11px] text-foreground">
          <span aria-hidden className="size-1.5 animate-pulse rounded-full bg-live" />
          {open.length}<span className="hidden sm:inline"> in progress</span>
        </span>
      ) : null}
    </a>
  );
}
