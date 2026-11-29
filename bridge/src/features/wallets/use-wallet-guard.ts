"use client";

import { useQuery } from "@tanstack/react-query";
import type { Hex } from "viem";

import { QIE_CHAIN_ID } from "@/config/qie";
import { checkWallet } from "@/engine/wallet-guard";
import { readClient } from "@/features/balances/clients";

/** Reads the wallet's code on BNB Chain, Ethereum and QIE once per address and applies the wallet guard. */
export function useWalletGuard(address: `0x${string}` | undefined) {
  return useQuery({
    queryKey: ["wallet-guard", address?.toLowerCase()],
    enabled: Boolean(address),
    staleTime: 10 * 60_000,
    queryFn: async () => {
      const ids = [56, 1, QIE_CHAIN_ID];
      const codes = await Promise.all(ids.map((id) => readClient(id).getCode({ address: address! }).catch(() => undefined)));
      return checkWallet(Object.fromEntries(ids.map((id, i) => [id, codes[i] as Hex | undefined])), QIE_CHAIN_ID);
    },
  }).data;
}
