"use client";

import { useQueries, useQuery } from "@tanstack/react-query";
import { useCallback, useMemo } from "react";
import { formatUnits } from "viem";

import { NON_EVM_TOKENS } from "@/engine/non-evm-tokens";
import { type Token, tokenKey } from "@/engine/tokens";
import { SOLANA_CHAIN_ID, TON_CHAIN_ID, TRON_CHAIN_ID, type Vm } from "@/engine/vm";

import { type Holding, priceKey } from "./use-holdings";

/**
 * What the connected Solana, Tron and TON wallets hold of the tokens the bridge takes there (revamp R4), in the same
 * shape as the EVM holdings so the picker ranks them together by USD. A chain that didn't answer is unknown, not zero.
 */

const VMS = [
  { vm: "svm", chainId: SOLANA_CHAIN_ID },
  { vm: "tvm", chainId: TRON_CHAIN_ID },
  { vm: "ton", chainId: TON_CHAIN_ID },
] as const;

const STALE_MS = 30_000;

async function read(vm: Exclude<Vm, "evm">, address: string, signal: AbortSignal): Promise<Record<string, string>> {
  const response = await fetch(`/api/balances/${vm}?address=${encodeURIComponent(address)}`, { signal, cache: "no-store" });
  const body = (await response.json()) as { balances?: Record<string, string>; error?: string };
  if (!response.ok || !body.balances) throw new Error(body.error ?? "Didn't answer");
  return body.balances;
}

export function useVmHoldings(accounts: Record<Vm, string | undefined>) {
  const queries = useQueries({
    queries: VMS.map(({ vm }) => ({
      queryKey: ["vm-balances", vm, accounts[vm]],
      queryFn: ({ signal }: { signal: AbortSignal }) => read(vm, accounts[vm]!, signal),
      enabled: Boolean(accounts[vm]),
      staleTime: STALE_MS,
      refetchInterval: () => (typeof document !== "undefined" && document.visibilityState === "visible" ? STALE_MS : false),
    })),
  });

  const held = useMemo(() => {
    const out: { token: Token; raw: bigint }[] = [];
    VMS.forEach(({ chainId }, i) => {
      const data = queries[i]?.data;
      if (!data) return;
      for (const t of NON_EVM_TOKENS.filter((x) => x.chainId === chainId)) {
        const raw = BigInt(data[t.address] ?? "0");
        if (raw > 0n) out.push({ token: t, raw });
      }
    });
    return out;
  }, [queries]);

  const keys = useMemo(() => [...new Set(held.map((h) => priceKey(h.token)).filter((k): k is string => Boolean(k)))].sort(), [held]);
  const prices = useQuery({
    queryKey: ["prices", keys],
    queryFn: async ({ signal }) => {
      const response = await fetch("/api/prices", { method: "POST", body: JSON.stringify({ keys }), signal, headers: { "content-type": "application/json" } });
      return response.ok ? ((await response.json()) as { prices: Record<string, number> }).prices : {};
    },
    enabled: keys.length > 0,
    staleTime: 60_000,
  });

  const holdings = useMemo<Holding[]>(
    () =>
      held.map(({ token, raw }) => {
        const amount = Number(formatUnits(raw, token.decimals));
        const key = priceKey(token);
        const price = key ? prices.data?.[key] : undefined;
        return { token, raw, amount, usd: price === undefined ? null : amount * price };
      }),
    [held, prices.data],
  );

  /** A token's balance was read (zero included); false while loading or after a failed read. */
  const known = useCallback(
    (t: Token) => {
      const i = VMS.findIndex((v) => v.chainId === t.chainId);
      return i >= 0 && Boolean(queries[i]?.data) && NON_EVM_TOKENS.some((x) => tokenKey(x) === tokenKey(t));
    },
    [queries],
  );

  return { holdings, known, loading: queries.some((q) => q.isLoading) };
}
