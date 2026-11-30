"use client";

import { useSyncExternalStore } from "react";

import type { Vm } from "@/engine/vm";

/**
 * Whether "Your wallets" is open. The panel lives in the header chip (once per page); the chip opens it, and connecting
 * a family (from the panel, the card or Activity) goes straight to that family's wallet list.
 */

let open = false;
const listeners = new Set<() => void>();
const set = (next: boolean) => {
  open = next;
  listeners.forEach((l) => l());
};

export function openWallets(): void {
  set(true);
}

export function closeWallets(): void {
  set(false);
}

export function useWalletsOpen(): boolean {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => open,
    () => false,
  );
}

/** Connect one family: AppKit's own wallet list for EVM, Solana or Tron; TON Connect's for TON. */
export async function connectFamily(vm: Vm): Promise<void> {
  closeWallets();
  if (vm === "ton") {
    const { connectTon } = await import("./ton");
    return connectTon();
  }
  const { appKit } = await import("./wallet-root");
  await appKit.open({ view: "Connect", namespace: vm === "evm" ? "eip155" : vm === "svm" ? "solana" : "tron" });
}
