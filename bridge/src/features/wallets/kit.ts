"use client";

import type { Vm } from "@/engine/vm";

import { appKit } from "./wallet-root";

/**
 * The parts of AppKit's instance the bridge uses beyond its own window: disconnect one chain family, and make a failed
 * Solana or Tron connect say why (AppKit's window says "Connection declined… a previous request is still active"
 * whatever happened, and keeps the real reason in its event stream, sent even with analytics off).
 */

export type Namespace = "eip155" | "solana" | "tron";

export const NAMESPACE: Record<Exclude<Vm, "ton">, Namespace> = { evm: "eip155", svm: "solana", tvm: "tron" };

export async function disconnectFamily(ns: Namespace): Promise<void> {
  await appKit.disconnect(ns);
}

/**
 * A connect that failed must not be tried again on every load: AppKit remembers the wallet it last used for each family,
 * and a request left pending in MetaMask makes its next connect fail as "a previous request is still active".
 */
export function forgetFamily(ns: Namespace): void {
  try {
    localStorage.removeItem(`@appkit/${ns}:connected_connector_id`);
    if (ns === "solana") localStorage.removeItem("@appkit/solana_wallet");
    const kept = (localStorage.getItem("@appkit/connected_namespaces") ?? "").split(",").filter((n) => n && n !== ns);
    localStorage.setItem("@appkit/connected_namespaces", kept.join(","));
  } catch {
    // Storage blocked (private mode): nothing was remembered either.
  }
}

/** A wallet's answer, in plain words. */
export function connectError(message: string | undefined, wallet: string | null, family: "Solana" | "Tron"): string {
  const who = wallet ?? "Your wallet";
  const text = message ?? "";
  if (/reject|denied|declin|cancel/i.test(text)) return `You said no in ${who}. Nothing was connected.`;
  if (/already pending|previous request|still active|-32002/i.test(text))
    return `${who} still has an older request open. Open ${who}, reject what's waiting there, then connect again.`;
  if (family === "Solana" && (!wallet || /metamask/i.test(wallet)))
    return `${who} didn't share a Solana address. In MetaMask only an account made from your recovery phrase has one; an imported account has none. Switch account in MetaMask, or use Phantom or Solflare.`;
  const why = text.split("\n")[0].trim().replace(/\.$/, "").slice(0, 140);
  return `${who} didn't connect for ${family}${why ? ` (${why})` : ""}. Connect again, or pick another wallet.`;
}

let watching = false;

/**
 * Once per page: when a Solana or Tron connect fails, close AppKit's window, forget that family's remembered wallet, and
 * say the real reason in a toast.
 */
export function watchConnectErrors(say: (text: string) => void): void {
  if (watching) return;
  watching = true;
  appKit.subscribeEvents((state) => {
    const data = state.data as { event?: string; properties?: { message?: string } } | undefined;
    if (data?.event !== "CONNECT_ERROR") return;
    const ns = appKit.getActiveChainNamespace();
    if (ns !== "solana" && ns !== "tron") return;
    // Only a connect the person is in the middle of (AppKit's window open on a wallet). A WalletConnect code nobody
    // scanned expires on its own ("Proposal expired"): that isn't a failure to report.
    if (!appKit.isOpen() || /expired|timed? ?out/i.test(data.properties?.message ?? "")) return;
    const wallet = appKit.getState().connectingWallet?.name ?? null;
    forgetFamily(ns);
    void appKit.close();
    say(connectError(data.properties?.message, wallet, ns === "solana" ? "Solana" : "Tron"));
  });
}
