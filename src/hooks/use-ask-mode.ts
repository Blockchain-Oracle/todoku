"use client";

import { useSyncExternalStore } from "react";

/**
 * Pay-for-me (C16): a pay flow opened with `?ask=1` makes a link for someone else to pay instead of paying. Read from
 * the address bar (no Suspense boundary needed), and only in the browser.
 */
const subscribe = (onChange: () => void) => {
  window.addEventListener("popstate", onChange);
  return () => window.removeEventListener("popstate", onChange);
};

export function isAskMode(): boolean {
  return typeof window !== "undefined" && new URLSearchParams(window.location.search).get("ask") === "1";
}

export function useAskMode(): boolean {
  return useSyncExternalStore(subscribe, isAskMode, () => false);
}
