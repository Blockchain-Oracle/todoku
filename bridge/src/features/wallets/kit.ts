"use client";

import type { Vm } from "@/engine/vm";

import { appKit, tronFailure } from "./wallet-root";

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

export interface ConnectNotice {
  title: string;
  body: string;
  /** The wallet that was picked, by name and logo (AppKit's own image for it). */
  wallet: string | null;
  icon: string | null;
  vm: "svm" | "tvm";
}

/** A wallet's answer, in plain words: a short title, and one line saying what to do. */
export function connectError(message: string | undefined, wallet: string | null, family: "Solana" | "Tron"): { title: string; body: string } {
  const who = wallet ?? "Your wallet";
  const text = message ?? "";
  const other = family === "Solana" ? "Phantom or Solflare" : "TronLink";
  // TronLink's own words (the adapter's), which AppKit would otherwise report as "User rejected the request".
  if (/already initiated a request|pop-up window has not been closed/i.test(text))
    return { title: `${who} is still waiting for you`, body: `A connection request is open there. Click ${who} in your browser's toolbar, approve or reject it, then try again.` };
  if (/locked|no wallet account/i.test(text)) return { title: `${who} is locked`, body: "Unlock it, or create an account in it, then try again." };
  if (/has not been authorized/i.test(text))
    return { title: `${who} hasn't approved this site`, body: `Click ${who} in your browser's toolbar, approve bridge.todokupay.xyz, then try again.` };
  // MetaMask has a Solana and a Tron address only on accounts made from its recovery phrase; an imported (private-key)
  // account is EVM-only, and MetaMask then connects with no address for that family.
  const metamask = !wallet || /metamask/i.test(wallet);
  const noAddress = {
    title: `No ${family} address in this account`,
    body: `MetaMask gives ${family} addresses only to accounts from your recovery phrase, not imported ones. Switch account in MetaMask, or use ${other}.`,
  };
  if (/no tron address|no address available/i.test(text))
    return metamask ? noAddress : { title: `${who} shared no ${family} address`, body: `Add a ${family} account in ${who}, then try again.` };
  if (/reject|denied|declin|cancel/i.test(text)) return { title: `You said no in ${who}`, body: "Nothing was connected. Try again when you're ready." };
  if (/already pending|previous request|still active|-32002/i.test(text))
    return { title: `${who} has an older request open`, body: `Open ${who}, reject what's waiting there, then try again.` };
  if (metamask) return noAddress;
  const why = text.split("\n")[0].trim().replace(/\.$/, "").slice(0, 120);
  return { title: `${who} didn't connect for ${family}`, body: `${why ? `${why}. ` : ""}Try again, or pick another wallet.` };
}

let watching = false;

/**
 * Once per page: when a Solana or Tron connect fails, close AppKit's window, forget that family's remembered wallet, and
 * say the real reason, with the wallet that was picked (AppKit's SELECT_WALLET; its connectingWallet is often empty).
 */
export function watchConnectErrors(say: (notice: ConnectNotice) => void): void {
  if (watching) return;
  watching = true;
  let picked: { name: string; at: number } | null = null;
  appKit.subscribeEvents((state) => {
    const data = state.data as { event?: string; properties?: { message?: string; name?: string } } | undefined;
    if (data?.event === "SELECT_WALLET" && data.properties?.name) {
      picked = { name: data.properties.name, at: Date.now() };
      return;
    }
    // AppKit reports a wallet's refusal as USER_REJECTED and anything else as CONNECT_ERROR.
    if (data?.event !== "CONNECT_ERROR" && data?.event !== "USER_REJECTED") return;
    const ns = appKit.getActiveChainNamespace();
    if (ns !== "solana" && ns !== "tron") return;
    // Only a connect the person is in the middle of (AppKit's window open on a wallet). A WalletConnect code nobody
    // scanned expires on its own ("Proposal expired"): that isn't a failure to report.
    if (!appKit.isOpen() || /expired|timed? ?out/i.test(data.properties?.message ?? "")) return;
    const connecting = appKit.getState().connectingWallet;
    const wallet = connecting?.name ?? (picked && Date.now() - picked.at < 120_000 ? picked.name : null);
    const connector = wallet ? appKit.getConnectors(ns).find((c) => c.name === wallet) : undefined;
    const icon = connecting?.imageUrl || (connector ? (appKit.getConnectorImage(connector) ?? null) : null);
    // For Tron, the wallet's own reason when it just gave one (AppKit's message is always "User rejected the request").
    const message = ns === "tron" && tronFailure.message && Date.now() - tronFailure.at < 10_000 ? tronFailure.message : data.properties?.message;
    tronFailure.message = null;
    forgetFamily(ns);
    void appKit.close();
    say({ ...connectError(message, wallet, ns === "solana" ? "Solana" : "Tron"), wallet, icon, vm: ns === "solana" ? "svm" : "tvm" });
  });
}
