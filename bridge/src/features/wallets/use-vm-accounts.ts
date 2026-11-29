"use client";

import { useAppKit, useAppKitAccount } from "@reown/appkit/react";
import { useConnection } from "wagmi";

import type { Vm } from "@/engine/vm";

import { connectTon, useTonAddress } from "./ton";

/**
 * Every wallet the person has connected, one per VM (revamp R4): the EVM wallet receives on BNB Chain and signs QIE's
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

/** Open the right wallet list for a VM (AppKit for EVM, Solana and Tron; TON Connect for TON). */
export function useConnectVm(): (vm: Vm) => void {
  const { open } = useAppKit();
  return (vm) => {
    if (vm === "ton") return void connectTon();
    void open({ view: "Connect", namespace: vm === "evm" ? "eip155" : vm === "svm" ? "solana" : "tron" });
  };
}
