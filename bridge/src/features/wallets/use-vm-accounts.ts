"use client";

import { useAppKitAccount } from "@reown/appkit/react";
import { useConnection } from "wagmi";

import type { Vm } from "@/engine/vm";

import { useTonAddress } from "./ton";
import { connectFamily } from "./wallet-sheet-store";

/**
 * Every wallet the person has connected, one per VM: the EVM wallet receives on BNB Chain and signs QIE's
 * release; a Solana, Tron or TON wallet sends from its own chain. Unknown = not connected.
 */
export function useVmAccounts(): Record<Vm, string | undefined> {
  const { address: evm } = useConnection();
  const sol = useAppKitAccount({ namespace: "solana" });
  const tron = useAppKitAccount({ namespace: "tron" });
  const ton = useTonAddress();
  return {
    evm,
    svm: sol.isConnected ? sol.address : undefined,
    tvm: tron.isConnected ? tron.address : undefined,
    ton: ton ?? undefined,
  };
}

/** Connect a VM's wallet: AppKit's own wallet list for EVM, Solana or Tron; TON Connect's for TON. */
export function useConnectVm(): (vm: Vm) => void {
  return (vm) => void connectFamily(vm);
}
