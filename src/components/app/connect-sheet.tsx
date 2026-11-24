"use client";

import { Loader2, Wallet } from "lucide-react";
import { type ReactNode, createContext, useCallback, useContext, useMemo, useState } from "react";
import { type Connector, useConnect, useConnectors } from "wagmi";

import { useConnection } from "@/hooks/use-connection";
import { Badge } from "@/components/ui/badge";
import { FormError } from "@/components/ui/form-error";
import { isQieWallet, orderConnectors } from "@/lib/wagmi";

import { ResponsiveSheet } from "./responsive-sheet";

/** One connect sheet for the whole app; any screen can open it with `useConnectSheet().open()`. */

const ConnectSheetContext = createContext<{ open: () => void; close: () => void } | null>(null);

export function useConnectSheet() {
  const ctx = useContext(ConnectSheetContext);
  if (!ctx) throw new Error("useConnectSheet must be used inside ConnectSheetProvider");
  return ctx;
}

const QIE_WALLET_URL = "https://qiewallet.me";

function connectErrorCopy(error: Error | null): string | null {
  if (!error) return null;
  const name = error.name ?? "";
  const message = error.message ?? "";
  if (name.includes("UserRejected") || message.includes("rejected")) return "You closed the request in your wallet.";
  if (name.includes("ProviderNotFound") || name.includes("ConnectorNotFound")) {
    return "That wallet isn’t available in this browser.";
  }
  return "Couldn’t connect. Try again.";
}

export function ConnectSheetProvider({ children }: { children: ReactNode }) {
  const [isOpen, setOpen] = useState(false);
  const open = useCallback(() => setOpen(true), []);
  const close = useCallback(() => setOpen(false), []);
  const value = useMemo(() => ({ open, close }), [open, close]);
  const { status } = useConnection();
  // The sheet closes by itself once the wallet is connected.
  const sheetOpen = isOpen && status !== "connected";

  return (
    <ConnectSheetContext.Provider value={value}>
      {children}
      <ResponsiveSheet
        open={sheetOpen}
        onOpenChange={setOpen}
        title="Connect a wallet"
        description="Pay with the QIE you already hold. Nothing moves until you approve it in your wallet."
      >
        <WalletList />
      </ResponsiveSheet>
    </ConnectSheetContext.Provider>
  );
}

function WalletList() {
  const { close } = useConnectSheet();
  const connectors = useConnectors();
  const { connect, error, isPending, variables } = useConnect();
  const wallets = orderConnectors(connectors);
  const pendingId = isPending ? (variables?.connector as Connector | undefined)?.id : undefined;
  const errorCopy = connectErrorCopy(error);

  if (wallets.length === 0) {
    return (
      <div className="flex flex-col items-center gap-4 rounded-3xl bg-wash px-6 py-8 text-center">
        <span className="grid size-12 place-items-center rounded-full bg-background">
          <Wallet className="size-5 text-success-ink" />
        </span>
        <div className="space-y-1">
          <p className="font-semibold">No wallet in this browser</p>
          <p className="text-sm text-muted-foreground">
            Install QIE Wallet, or open Todoku inside the QIE Wallet app.
          </p>
        </div>
        <a
          href={QIE_WALLET_URL}
          target="_blank"
          rel="noreferrer"
          className="inline-flex h-11 items-center rounded-full bg-primary px-5 text-[15px] font-semibold text-primary-foreground"
        >
          Get QIE Wallet
        </a>
      </div>
    );
  }

  return (
    <div className="space-y-3 pb-2">
      <ul className="space-y-2">
        {wallets.map((connector) => {
          const recommended = isQieWallet(connector);
          const pending = pendingId === connector.id;
          return (
            <li key={connector.uid}>
              <button
                type="button"
                disabled={isPending}
                onClick={() => connect({ connector }, { onSuccess: close })}
                className="flex w-full items-center gap-3 rounded-2xl border border-border bg-card px-4 py-3 text-left transition-colors hover:bg-muted disabled:opacity-60"
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- wallet icons are data URIs from EIP-6963 */}
                <img
                  src={recommended ? "/logos/qie-wallet.png" : (connector.icon ?? "/logos/qie-wallet.png")}
                  alt=""
                  className="size-10 rounded-xl bg-muted object-contain p-1"
                />
                <span className="flex-1">
                  <span className="block font-semibold">{recommended ? "QIE Wallet" : connector.name}</span>
                  <span className="block text-sm text-muted-foreground">
                    {recommended ? "Made for QIE. Names and badges show up here." : "Browser wallet"}
                  </span>
                </span>
                {pending ? (
                  <Loader2 className="size-5 animate-spin text-muted-foreground" />
                ) : recommended ? (
                  <Badge className="rounded-full bg-success text-success-foreground">Recommended</Badge>
                ) : null}
              </button>
            </li>
          );
        })}
      </ul>
      {pendingId ? <p className="text-center text-sm text-muted-foreground">Confirm in your wallet…</p> : null}
      {errorCopy ? <FormError className="text-center">{errorCopy}</FormError> : null}
    </div>
  );
}
