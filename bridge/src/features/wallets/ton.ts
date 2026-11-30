"use client";

import type { TonConnectUI } from "@tonconnect/ui-react";
import { useSyncExternalStore } from "react";

/**
 * TON wallets through TON Connect. Loaded on
 * first use, or at start when this browser already has a TON session (TON Connect keeps it in localStorage), so the
 * EVM-only path never downloads it.
 */

const SESSION_KEY = "ton-connect-storage_bridge-connection";

let ui: Promise<TonConnectUI> | null = null;
let address: string | null = null;
/** The site's theme, so TON Connect's window matches it (and AppKit's) in light and dark. */
let mode: "light" | "dark" = "light";
/** Payday Paper's ink, the same accent AppKit's window uses. */
const TON_ACCENT = { LIGHT: "#161617", DARK: "#F2EFE9" } as const;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

/** The friendly, non-bounceable form ("UQ…") that wallets show and Relay takes. */
async function friendly(raw: string): Promise<string> {
  const { Address } = await import("@ton/core");
  return Address.parse(raw).toString({ bounceable: false, urlSafe: true });
}

export function tonConnect(): Promise<TonConnectUI> {
  ui ??= import("@tonconnect/ui-react").then(({ TonConnectUI, THEME }) => {
    const instance = new TonConnectUI({
      manifestUrl: `${window.location.origin}/tonconnect-manifest.json`,
      uiPreferences: {
        theme: mode === "dark" ? THEME.DARK : THEME.LIGHT,
        borderRadius: "m",
        colorsSet: { [THEME.LIGHT]: { accent: TON_ACCENT.LIGHT }, [THEME.DARK]: { accent: TON_ACCENT.DARK } },
      },
    });
    instance.onStatusChange(async (wallet) => {
      address = wallet?.account.address ? await friendly(wallet.account.address) : null;
      emit();
    });
    return instance;
  });
  return ui;
}

/** Open TON Connect's wallet list. */
export async function connectTon(): Promise<void> {
  const instance = await tonConnect();
  if (!instance.connected) await instance.openModal();
}

/** Follow the site's theme (called with AppKit's, from the wallet layer). */
export function setTonTheme(next: "light" | "dark"): void {
  mode = next;
  if (!ui) return;
  void ui.then((instance) => {
    instance.uiOptions = { uiPreferences: { theme: next === "dark" ? ("DARK" as never) : ("LIGHT" as never) } };
  });
}

/** Close TON Connect's window if it's open (before AppKit's opens: never two wallet windows at once). */
export function closeTonModal(): void {
  if (!ui) return;
  void ui.then((instance) => {
    if (instance.modalState.status === "opened") instance.closeModal();
  });
}

export async function disconnectTon(): Promise<void> {
  if (!ui) return;
  await (await ui).disconnect();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  // A session from an earlier visit: restore it now (TON Connect reconnects on its own once loaded).
  if (!ui && typeof window !== "undefined" && window.localStorage.getItem(SESSION_KEY)) void tonConnect();
  return () => listeners.delete(listener);
}

/** The connected TON wallet's address, or null. */
export function useTonAddress(): string | null {
  return useSyncExternalStore(
    subscribe,
    () => address,
    () => null,
  );
}
