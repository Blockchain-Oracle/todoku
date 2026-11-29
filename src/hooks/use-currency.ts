"use client";

import { useSyncExternalStore } from "react";

import { formatNaira } from "@/lib/format";

/**
 * Which money the app shows totals in: naira (the bills' own unit) or dollars (what QIE is priced in). One choice per
 * device, shared by every screen that shows a total (sidebar, Home, Wallet), and switched from the Wallet's toggle.
 */

export type Currency = "NGN" | "USD";

const KEY = "todoku:currency";
const EVENT = "todoku:currency";

function read(): Currency {
  try {
    return localStorage.getItem(KEY) === "USD" ? "USD" : "NGN";
  } catch {
    return "NGN";
  }
}

function subscribe(onChange: () => void) {
  window.addEventListener(EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

export function setCurrency(currency: Currency) {
  try {
    localStorage.setItem(KEY, currency);
  } catch {
    // Not remembered this time; the switch still applies until reload.
  }
  window.dispatchEvent(new Event(EVENT));
}

export function useCurrency(): Currency {
  return useSyncExternalStore(subscribe, read, () => "NGN");
}

const usd = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** "$1.17", or "<$0.01" for dust that isn't zero. */
export function formatUsd(value: number): string {
  if (value > 0 && value < 0.01) return "<$0.01";
  return usd.format(value);
}

/** One amount in the chosen money; "—" when it couldn't be priced. */
export function formatMoney(currency: Currency, value: { ngn: number | null; usd: number | null }): string {
  if (currency === "USD") return value.usd != null ? formatUsd(value.usd) : "—";
  return value.ngn != null ? formatNaira(value.ngn) : "—";
}
