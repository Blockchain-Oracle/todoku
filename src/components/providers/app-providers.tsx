"use client";

import { PrivyProvider, useIdentityToken, usePrivy } from "@privy-io/react-auth";
import { WagmiProvider } from "@privy-io/wagmi";
import { QueryClient, QueryClientProvider, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTheme } from "next-themes";
import { type ReactNode, useEffect, useRef, useState } from "react";

import { toast } from "sonner";

import { Toaster } from "@/components/ui/sonner";
import { clientEnv } from "@/config/env";
import { useConnection } from "@/hooks/use-connection";
import { sessionQuery } from "@/hooks/session-query";
import { appChain } from "@/lib/network";
import { wagmiConfig } from "@/lib/wagmi";

import { WalletSignInHint } from "./wallet-sign-in-hint";

/**
 * Wallet, sign-in and data providers for the app routes only: the landing page and public pages ship no wallet code.
 *
 * Getting in (S1, 29 Nov): Privy signs people in two ways, a passkey that creates a Todoku wallet for them, or a
 * wallet they already have (QIE Wallet, MetaMask, any phone wallet by QR). Signing in IS connecting: `SessionSync`
 * hands Privy's identity token to our server, which sets the one session cookie every API route reads.
 *
 * QIE is the only supported chain and deliberately not Privy's `defaultChain`: a default chain is sent as a
 * *required* WalletConnect namespace, and phone wallets that don't know chain 1990 would refuse the session.
 */
export function AppProviders({ children }: { children: ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: { refetchIntervalInBackground: false, refetchOnWindowFocus: true, retry: 1 },
        },
      }),
  );
  const { resolvedTheme } = useTheme();
  const appId = clientEnv.NEXT_PUBLIC_PRIVY_APP_ID;
  if (!appId) throw new Error("NEXT_PUBLIC_PRIVY_APP_ID is not set");

  return (
    <PrivyProvider
      appId={appId}
      config={{
        loginMethods: ["passkey", "wallet"],
        supportedChains: [appChain],
        appearance: {
          theme: resolvedTheme === "dark" ? "dark" : "light",
          accentColor: resolvedTheme === "dark" ? "#F2EFE9" : "#161617",
          logo: "/icon.png",
          landingHeader: "Sign in to Todoku",
          walletChainType: "ethereum-only",
          // Browser wallets first (QIE Wallet announces itself), then the ones people carry on their phones.
          walletList: ["detected_ethereum_wallets", "metamask", "wallet_connect_qr", "coinbase_wallet", "rainbow"],
        },
        embeddedWallets: {
          // A passkey account gets its wallet right after sign-up (connect-sheet.tsx), not from Privy's modal.
          ethereum: { createOnLogin: "off" },
          // The review sheet is the confirmation: Pay sends; no second Privy pop-up per payment.
          showWalletUIs: false,
        },
        externalWallets: { walletConnect: { enabled: true } },
        walletConnectCloudProjectId: clientEnv.NEXT_PUBLIC_REOWN_PROJECT_ID,
      }}
    >
      <QueryClientProvider client={queryClient}>
        <WagmiProvider config={wagmiConfig}>
          <SessionSync />
          <WalletSignInHint />
          {children}
          <Toaster position="top-center" richColors closeButton mobileOffset={{ top: "max(env(safe-area-inset-top), 16px)" }} />
        </WagmiProvider>
      </QueryClientProvider>
    </PrivyProvider>
  );
}

/**
 * Keeps our session cookie in step with Privy: signed in with a wallet → the cookie names that wallet (one call,
 * no extra signature: Privy already proved it); switched wallet → re-synced; signed out of Privy → cookie cleared.
 */
function SessionSync() {
  const { ready, authenticated, logout } = usePrivy();
  const { identityToken } = useIdentityToken();
  const { address } = useConnection();
  const session = useQuery(sessionQuery());
  const queryClient = useQueryClient();
  const syncing = useRef<string | null>(null);
  const failures = useRef(0);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    // Local screenshots run as a fixed address (use-connection.ts): leave that session alone.
    if (process.env.NODE_ENV === "development" && process.env.NEXT_PUBLIC_DEV_AS_ADDRESS) return;
    if (!ready || session.isPending) return;
    const signedInAs = session.data?.address?.toLowerCase() ?? null;
    if (authenticated && identityToken && address) {
      const wallet = address.toLowerCase();
      if (signedInAs === wallet || syncing.current === wallet) return;
      syncing.current = wallet;
      void fetch("/api/auth/privy", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ identityToken, address }),
      })
        .then(async (response) => {
          if (!response.ok) throw new Error("sign_in_refused");
          failures.current = 0;
          await queryClient.invalidateQueries({ queryKey: ["session"] });
        })
        .catch(() => {
          syncing.current = null;
          failures.current += 1;
          if (failures.current < 2) {
            setTimeout(() => setRetry((n) => n + 1), 1500);
            return;
          }
          // Twice refused: start over from the sign-in page with the reason, instead of a spinner that never ends.
          failures.current = 0;
          toast.error("Couldn’t finish signing you in. Try again.");
          void logout();
        });
      return;
    }
    if (!authenticated && signedInAs) {
      syncing.current = null;
      void fetch("/api/auth/logout", { method: "POST" }).then(() => queryClient.invalidateQueries({ queryKey: ["session"] }));
    }
  }, [ready, authenticated, identityToken, address, session.isPending, session.data?.address, queryClient, retry, logout]);

  return null;
}
