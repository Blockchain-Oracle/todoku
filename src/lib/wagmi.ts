import { createConfig } from "@privy-io/wagmi";
import { fallback, http } from "wagmi";

import { appChain, appRpcUrls } from "./network";

/**
 * wagmi for QIE, driven by Privy (S1, 29 Nov): Privy owns the connectors (a passkey wallet created for the person,
 * detected browser wallets such as QIE Wallet, MetaMask, any phone wallet by WalletConnect) and keeps the active one
 * in wagmi, so every wagmi hook the app uses (`useSendTransaction`, `useSignTypedData`, `useBalance`…) works the
 * same for both kinds of wallet.
 * - HTTP only (QIE has no public WebSocket), batched, with a fallback across the network's public nodes.
 */
export const wagmiConfig = createConfig({
  chains: [appChain],
  transports: {
    [appChain.id]: fallback(appRpcUrls.map((url) => http(url, { batch: true, retryCount: 1 }))),
  },
  ssr: true,
});

declare module "wagmi" {
  interface Register {
    config: typeof wagmiConfig;
  }
}
