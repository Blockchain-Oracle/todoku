"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { WagmiProvider, useConnect, useConnection, useConnectors } from "wagmi";

import { Toaster } from "@/components/ui/sonner";
import { isQieWallet, orderConnectors, wagmiConfig } from "@/lib/wagmi";

/**
 * Wallet and data providers for the app routes only: the landing page and public pages ship no wallet code.
 * Query defaults follow the plan: no background polling, refetch when the window regains focus.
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

  return (
    <WagmiProvider config={wagmiConfig}>
      <QueryClientProvider client={queryClient}>
        <QieWalletAutoConnect />
        {children}
        <Toaster position="top-center" richColors closeButton mobileOffset={{ top: "max(env(safe-area-inset-top), 16px)" }} />
      </QueryClientProvider>
    </WagmiProvider>
  );
}

/**
 * Inside QIE Wallet's in-app browser there is nothing to choose: connect straight away (once). On desktop the
 * extension is offered first in the connect sheet instead, so nobody gets a wallet popup they did not ask for.
 */
function QieWalletAutoConnect() {
  const { status } = useConnection();
  const connectors = useConnectors();
  const { connect } = useConnect();
  const tried = useRef(false);

  useEffect(() => {
    if (tried.current || status !== "disconnected") return;
    const mobile = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
    if (!mobile) return;
    const qie = orderConnectors(connectors).find(isQieWallet);
    if (!qie) return;
    tried.current = true;
    connect({ connector: qie });
  }, [status, connectors, connect]);

  return null;
}
