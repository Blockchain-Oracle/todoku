"use client";

import { useSyncExternalStore } from "react";

/** The current time, refreshed every `intervalMs` (countdowns and "next claim in" labels). */
export function useNow(intervalMs = 30_000): number {
  return useSyncExternalStore(
    (onChange) => {
      const id = setInterval(onChange, intervalMs);
      return () => clearInterval(id);
    },
    () => Math.floor(Date.now() / intervalMs) * intervalMs,
    () => 0,
  );
}
