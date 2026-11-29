"use client";

import { type AppKitNetwork, solana, tronMainnet } from "@reown/appkit/networks";
import { createAppKit } from "@reown/appkit/react";
import { SolanaAdapter } from "@reown/appkit-adapter-solana/react";
import { TronAdapter } from "@reown/appkit-adapter-tron";
import { TronLinkAdapter } from "@tronweb3/tronwallet-adapter-tronlink";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useTheme } from "next-themes";
import { type ReactNode, useEffect } from "react";
import { WagmiProvider } from "wagmi";

import { clientEnv } from "@/config/env";

import { networks, projectId, qie, wagmiAdapter, wagmiConfig } from "./config";

/**
 * The wallet layer, loaded after first paint (see with-wallet.tsx). `createAppKit` runs once, at module scope, as
 * Reown's Next guide says. Email, socials, AppKit's own swaps/on-ramp/history and analytics are off: the bridge
 * connects self-custody wallets and keeps every flow on its own pages (Hashi did the same).
 */

/**
 * Solana and Tron wallets beside the EVM one (revamp R4): each VM connects on its own, and the EVM wallet stays the
 * one that receives on BNB Chain and signs QIE's release. TON connects through TON Connect (features/wallets/ton.ts):
 * AppKit's TON adapter can't connect remotely (context/bridge/08 §3.5).
 */
const solanaAdapter = new SolanaAdapter();
const tronAdapter = new TronAdapter({ walletAdapters: [new TronLinkAdapter({ openUrlWhenWalletNotFound: false, checkTimeout: 3000 })] });

/** Payday Paper's ink is the action colour, so AppKit's accent follows it in each theme. */
const ACCENT = { light: "#161617", dark: "#F2EFE9" } as const;

export const appKit = createAppKit({
  adapters: [wagmiAdapter, solanaAdapter, tronAdapter],
  // Two viem type copies disagree on chain formatters; the values are AppKit's own networks (Hashi cast the same way).
  networks: [...networks, solana, tronMainnet] as unknown as [AppKitNetwork, ...AppKitNetwork[]],
  defaultNetwork: qie,
  projectId,
  metadata: {
    name: "Todoku Bridge",
    description: "Bridge to QIE, and back.",
    url: typeof window === "undefined" ? clientEnv.NEXT_PUBLIC_APP_URL : window.location.origin,
    icons: [`${clientEnv.NEXT_PUBLIC_APP_URL}/icon.png`],
  },
  chainImages: { [qie.id]: "/tokens/qie.webp" },
  features: { analytics: false, email: false, socials: false, swaps: false, onramp: false, history: false, send: false, receive: false },
  enableWalletGuide: false,
  themeVariables: {
    "--apkt-font-family": "var(--font-funnel-sans), system-ui, sans-serif",
    "--apkt-border-radius-master": "4px",
  },
});

/** One client for every query in the app (token lists, balances, prices, quotes, leg status). */
export const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 10_000, refetchOnWindowFocus: false, retry: 1 } },
});

/**
 * Providers for one wallet island. Several islands (header chip, card) each render this with the same config and
 * query client, so they share one wallet state and one cache. AppKit itself reconnects once on load.
 */
export function WalletRoot({ children }: { children: ReactNode }) {
  return (
    <WagmiProvider config={wagmiConfig} reconnectOnMount={false}>
      <QueryClientProvider client={queryClient}>
        <ThemeSync />
        {children}
      </QueryClientProvider>
    </WagmiProvider>
  );
}

/** AppKit's modal follows the site theme. Keyed on the theme only (Hashi: keying on AppKit's setters looped forever). */
function ThemeSync() {
  const { resolvedTheme } = useTheme();
  useEffect(() => {
    const mode = resolvedTheme === "dark" ? "dark" : "light";
    appKit.setThemeMode(mode);
    appKit.setThemeVariables({ "--apkt-accent": ACCENT[mode] });
  }, [resolvedTheme]);
  return null;
}
