"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useSyncExternalStore } from "react";

/**
 * Sale mode (C10): an agent selling to a customer opens any pay screen with `?sale=1` (from the dashboard's New
 * sale). The quote then asks for the agent price and the review sheet takes a customer note. The URL is read in
 * the browser only, inside Suspense (`SaleModeFromUrl` sits in the pay header), and shared through this tiny store
 * so the review sheet, outside that boundary, sees it too.
 */

let sale = false;
const listeners = new Set<() => void>();

function setSale(next: boolean) {
  if (sale === next) return;
  sale = next;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useSaleMode(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => sale,
    () => false,
  );
}

/** Where Back leaves a pay screen to: the dashboard while selling, Home otherwise. */
export function useSaleHome(): string {
  return useSaleMode() ? "/app/agent" : "/app";
}

/** Keeps a link in sale mode (a saved recipient, "buy again"). */
export function useSaleHref(): (href: string) => string {
  const on = useSaleMode();
  return (href) => (on ? `${href}${href.includes("?") ? "&" : "?"}sale=1` : href);
}

export function SaleModeFromUrl() {
  const on = useSearchParams().get("sale") === "1";
  useEffect(() => {
    setSale(on);
    return () => setSale(false);
  }, [on]);
  return null;
}
