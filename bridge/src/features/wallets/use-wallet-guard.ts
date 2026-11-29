"use client";

import { useQuery } from "@tanstack/react-query";
import type { Hex } from "viem";

import { QIE_CHAIN_ID } from "@/config/qie";
import { checkWallet } from "@/engine/wallet-guard";
import { readClient } from "@/features/balances/clients";

/**
 * Reads the wallet's code on BNB Chain, Ethereum and QIE once per address, then applies the wallet guard to the chains
 * this pair's QIE-bridge step really touches (`chainIds`; none for a swap on QIE itself).
 */
export function useWalletGuard(address: `0x${string}` | undefined, chainIds: number[]) {
  const codes = useQuery({
    queryKey: ["wallet-guard", address?.toLowerCase()],
    enabled: Boolean(address),
    staleTime: 10 * 60_000,
    queryFn: async () => {
      const ids = [56, 1, QIE_CHAIN_ID];
      const found = await Promise.all(ids.map((id) => readClient(id).getCode({ address: address! }).catch(() => undefined)));
      return Object.fromEntries(ids.map((id, i) => [id, found[i] as Hex | undefined])) as Record<number, Hex | undefined>;
    },
  }).data;
  if (!codes) return undefined;
  return checkWallet(Object.fromEntries(chainIds.map((id) => [id, codes[id]])), QIE_CHAIN_ID);
}
