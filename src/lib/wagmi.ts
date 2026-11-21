import { type Connector, createConfig, fallback, http, injected } from "wagmi";

import { QIE_WALLET_RDNS } from "@/config/chain";

import { appChain, appRpcUrls } from "./network";

/**
 * wagmi for QIE (context/02-wallet-and-identity/qie-wallet.md):
 * - Wallets are found through EIP-6963 (wagmi's multi-injected discovery). QIE Wallet announces `me.qiewallet`.
 * - A fallback injected connector reads `window.qie`, QIE Wallet's own provider, for browsers where it does not
 *   announce itself. QIE Wallet also reports `isMetaMask`, so it is never identified through `window.ethereum`.
 * - HTTP only (QIE has no public WebSocket), batched, with a fallback across the network's public nodes.
 */

type QieWindow = Window & { qie?: unknown };

export const QIE_WINDOW_CONNECTOR_ID = "qieWindow";

export const wagmiConfig = createConfig({
  chains: [appChain],
  multiInjectedProviderDiscovery: true,
  connectors: [
    injected({
      target: () => ({
        id: QIE_WINDOW_CONNECTOR_ID,
        name: "QIE Wallet",
        icon: "/logos/qie-wallet.png",
        provider: (window) => (window as QieWindow | undefined)?.qie as never,
      }),
    }),
  ],
  transports: {
    [appChain.id]: fallback(appRpcUrls.map((url) => http(url, { batch: true, retryCount: 1 }))),
  },
  ssr: true,
});

export function isQieWallet(connector: Pick<Connector, "id" | "name">): boolean {
  return connector.id === QIE_WALLET_RDNS || connector.id === QIE_WINDOW_CONNECTOR_ID;
}

/**
 * The wallets to offer, QIE Wallet first. The `window.qie` fallback is dropped when QIE Wallet already
 * announced itself through EIP-6963 (both would be the same wallet), and when no `window.qie` exists.
 */
export function orderConnectors(connectors: readonly Connector[]): Connector[] {
  const announced = connectors.some((c) => c.id === QIE_WALLET_RDNS);
  const hasWindowQie = typeof window !== "undefined" && Boolean((window as QieWindow).qie);
  return connectors
    .filter((c) => c.id !== QIE_WINDOW_CONNECTOR_ID || (!announced && hasWindowQie))
    .sort((a, b) => Number(isQieWallet(b)) - Number(isQieWallet(a)));
}

declare module "wagmi" {
  interface Register {
    config: typeof wagmiConfig;
  }
}
