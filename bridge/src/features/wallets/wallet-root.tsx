"use client";

import { type AppKitNetwork, solana, tronMainnet } from "@reown/appkit/networks";
import { createAppKit } from "@reown/appkit/react";
import { SolanaAdapter } from "@reown/appkit-adapter-solana/react";
import { TronAdapter } from "@reown/appkit-adapter-tron";
import { BinanceWalletAdapter } from "@tronweb3/tronwallet-adapter-binance";
import { BitKeepAdapter } from "@tronweb3/tronwallet-adapter-bitkeep";
import { MetaMaskAdapter as MetaMaskTronAdapter } from "@tronweb3/tronwallet-adapter-metamask-tron";
import { OkxWalletAdapter } from "@tronweb3/tronwallet-adapter-okxwallet";
import { TronLinkAdapter } from "@tronweb3/tronwallet-adapter-tronlink";
import { TrustAdapter } from "@tronweb3/tronwallet-adapter-trust";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useTheme } from "next-themes";
import { type ReactNode, useEffect } from "react";
import { WagmiProvider } from "wagmi";

import { clientEnv } from "@/config/env";

import { networks, projectId, qie, wagmiAdapter, wagmiConfig } from "./config";
import { setTonTheme } from "./ton";

/**
 * The wallet layer, loaded after first paint (see with-wallet.tsx). `createAppKit` runs once, at module scope, as
 * Reown's Next guide says. Email, socials, AppKit's own swaps/on-ramp/history and analytics are off: the bridge
 * connects self-custody wallets and keeps every flow on its own pages.
 */

/**
 * Solana and Tron wallets beside the EVM one: each VM connects on its own, and the EVM wallet stays the
 * one that receives on BNB Chain and signs QIE's release. TON connects through TON Connect (features/wallets/ton.ts):
 * AppKit's TON adapter can't connect remotely.
 */
const solanaAdapter = new SolanaAdapter();
/**
 * What a Tron wallet last said when a connect failed. AppKit reports every one of them as "User rejected the request",
 * whether TronLink said no, is locked or already has a connection pop-up waiting, or MetaMask's account has no Tron
 * address (its adapter then finishes without one instead of failing); the wallet's own words are kept here for the
 * notice (features/wallets/kit.ts).
 */
export const tronFailure: { message: string | null; at: number } = { message: null, at: 0 };

const NO_TRON_ADDRESS = "No Tron address shared";

function explained<T extends { connect: (options?: Record<string, unknown>) => Promise<void>; address: string | null }>(adapter: T): T {
  const connect = adapter.connect.bind(adapter);
  const failed = (message: string | null) => {
    tronFailure.message = message;
    tronFailure.at = Date.now();
  };
  adapter.connect = async (options?: Record<string, unknown>) => {
    try {
      await connect(options);
    } catch (error) {
      failed((error as { message?: string } | null)?.message ?? null);
      throw error;
    }
    if (!adapter.address) failed(NO_TRON_ADDRESS);
  };
  return adapter;
}

// Every Tron wallet Reown lists an adapter for (installation#tron): TronLink alone left MetaMask, Trust, OKX, Bitget and
// Binance users with nothing to pick on Tron.
const tronAdapter = new TronAdapter({
  walletAdapters: [
    new TronLinkAdapter({ openUrlWhenWalletNotFound: false, checkTimeout: 3000 }),
    new MetaMaskTronAdapter(),
    new TrustAdapter({ openUrlWhenWalletNotFound: false }),
    new OkxWalletAdapter({ openUrlWhenWalletNotFound: false }),
    new BitKeepAdapter({ openUrlWhenWalletNotFound: false }),
    new BinanceWalletAdapter({ openUrlWhenWalletNotFound: false }),
  ].map(explained),
});

/** Payday Paper's ink is the action colour, so AppKit's accent follows it in each theme. */
const ACCENT = { light: "#161617", dark: "#F2EFE9" } as const;

export const appKit = createAppKit({
  adapters: [wagmiAdapter, solanaAdapter, tronAdapter],
  // Two viem type copies disagree on chain formatters; the values are AppKit's own networks.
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
  // The bridge switches chains itself, step by step; AppKit's own network list mixed EVM chains with Solana and TRON and
  // left people unsure what was connected where. Todoku's "Your wallets" shows each family instead.
  enableNetworkSwitch: false,
  // A wallet sitting on a chain the bridge doesn't list (Linea, zkSync…) is fine: no "switch network" dialog.
  allowUnsupportedChain: true,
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

/** AppKit's modal follows the site theme. Keyed on the theme only. */
function ThemeSync() {
  const { resolvedTheme } = useTheme();
  useEffect(() => {
    const mode = resolvedTheme === "dark" ? "dark" : "light";
    appKit.setThemeMode(mode);
    appKit.setThemeVariables({ "--apkt-accent": ACCENT[mode] });
    setTonTheme(mode);
  }, [resolvedTheme]);
  return null;
}
