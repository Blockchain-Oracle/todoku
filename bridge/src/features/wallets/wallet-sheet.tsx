"use client";

/* eslint-disable @next/next/no-img-element -- chain logos and the wallets' own icons (data URIs or remote) */
import { useAppKitAccount, useWalletInfo } from "@reown/appkit/react";
import { Check, Loader2, LogOut } from "lucide-react";
import { useState } from "react";
import { useConnection } from "wagmi";

import { Button } from "@/components/ui/button";
import { ResponsiveSheet } from "@/components/ui/responsive-sheet";
import { findChain } from "@/engine/chains";
import { SOLANA_CHAIN_ID, TON_CHAIN_ID, TRON_CHAIN_ID, type Vm } from "@/engine/vm";
import { shortAddress } from "@/lib/format";
import { cn } from "@/lib/utils";

import { NAMESPACE, disconnectFamily } from "./kit";
import { disconnectTon, useTonAddress } from "./ton";
import { closeWallets, connectFamily, useWalletsOpen } from "./wallet-sheet-store";

/**
 * "Your wallets": one row per chain family the bridge uses (EVM, Solana, Tron, TON), each saying what's connected (the
 * wallet's own icon and the address) or what it's for, with Connect or Disconnect. It replaces AppKit's Account view,
 * which knows one family at a time. Connect opens AppKit's own wallet list for that family (TON Connect's for TON).
 */

export const FAMILIES: { vm: Vm; name: string; does: string; chainId: number }[] = [
  { vm: "evm", name: "EVM", does: "Ethereum, Base, BNB Chain, QIE and 4 more", chainId: 1 },
  { vm: "svm", name: "Solana", does: "SOL, USDC and USDT on Solana", chainId: SOLANA_CHAIN_ID },
  { vm: "tvm", name: "Tron", does: "TRX and USDT on Tron", chainId: TRON_CHAIN_ID },
  { vm: "ton", name: "TON", does: "TON and USDT on TON", chainId: TON_CHAIN_ID },
];

export interface FamilyConnection {
  address: string;
  wallet: string | null;
  icon: string | null;
}

/** What's connected, per family. */
export function useFamilyConnections(): Record<Vm, FamilyConnection | null> {
  const evm = useConnection();
  const sol = useAppKitAccount({ namespace: "solana" });
  const tron = useAppKitAccount({ namespace: "tron" });
  const solInfo = useWalletInfo("solana").walletInfo;
  const tronInfo = useWalletInfo("tron").walletInfo;
  const ton = useTonAddress();
  return {
    evm: evm.address ? { address: evm.address, wallet: evm.connector?.name ?? null, icon: evm.connector?.icon ?? null } : null,
    svm: sol.isConnected && sol.address ? { address: sol.address, wallet: solInfo?.name ?? null, icon: solInfo?.icon ?? null } : null,
    tvm: tron.isConnected && tron.address ? { address: tron.address, wallet: tronInfo?.name ?? null, icon: tronInfo?.icon ?? null } : null,
    ton: ton ? { address: ton, wallet: null, icon: null } : null,
  };
}

export function ChainLogo({ chainId, size = 36, className }: { chainId: number; size?: number; className?: string }) {
  const chain = findChain(chainId);
  return <img src={chain?.logo} alt="" width={size} height={size} className={cn("shrink-0 rounded-full", className)} style={{ width: size, height: size }} />;
}

export function WalletsSheet() {
  const open = useWalletsOpen();
  const connected = useFamilyConnections();
  const [busy, setBusy] = useState<Vm | null>(null);

  async function disconnect(vm: Vm) {
    setBusy(vm);
    try {
      if (vm === "ton") await disconnectTon();
      else await disconnectFamily(NAMESPACE[vm]);
    } finally {
      setBusy(null);
    }
  }

  return (
    <ResponsiveSheet open={open} onOpenChange={(next) => (next ? undefined : closeWallets())} title={FAMILIES.some((f) => connected[f.vm]) ? "Your wallets" : "Connect a wallet"}>
      <div className="flex flex-col gap-2 pb-2">
        <p className="pb-1 text-sm text-muted-foreground">One wallet for each kind of chain. Connect the one you send from; QIE&apos;s side needs an EVM wallet.</p>
        <ul className="flex flex-col gap-2">
          {FAMILIES.map((f) => {
            const c = connected[f.vm];
            return (
              <li key={f.vm} className={cn("flex items-center gap-3 rounded-[20px] p-3 ring-1 ring-inset", c ? "bg-card ring-border" : "bg-secondary/55 ring-transparent")}>
                <span className="relative">
                  <ChainLogo chainId={f.chainId} />
                  {c?.icon ? (
                    <img src={c.icon} alt="" width={18} height={18} className="absolute -bottom-1 -right-1 size-[18px] rounded-md bg-card ring-2 ring-card" />
                  ) : c ? (
                    <span className="absolute -bottom-1 -right-1 grid size-[18px] place-items-center rounded-full bg-success text-success-foreground ring-2 ring-card">
                      <Check className="size-2.5" />
                    </span>
                  ) : null}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5">
                    <span className="font-semibold">{f.name}</span>
                    {c?.wallet ? <span className="truncate text-sm text-muted-foreground">· {c.wallet}</span> : null}
                  </span>
                  <span className={cn("block truncate text-sm", c ? "font-mono text-foreground/80" : "text-muted-foreground")}>{c ? shortAddress(c.address) : f.does}</span>
                </span>
                {c ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-9 shrink-0 rounded-full px-3 text-muted-foreground hover:text-foreground"
                    disabled={busy === f.vm}
                    aria-label={`Disconnect ${f.name}`}
                    onClick={() => void disconnect(f.vm)}
                  >
                    {busy === f.vm ? <Loader2 className="size-4 animate-spin" /> : <LogOut className="size-4" />}
                    <span className="hidden sm:inline">Disconnect</span>
                  </Button>
                ) : (
                  <Button size="sm" className="h-9 shrink-0 rounded-full px-4" onClick={() => void connectFamily(f.vm)}>
                    Connect
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    </ResponsiveSheet>
  );
}
