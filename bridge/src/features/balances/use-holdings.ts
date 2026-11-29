"use client";

import { useQueries, useQuery } from "@tanstack/react-query";
import { useCallback, useMemo } from "react";
import { erc20Abi, formatUnits } from "viem";

import { QIE_CHAIN_ID, QIE_CONTRACTS } from "@/config/qie";
import { chainById, EVM_CHAINS } from "@/engine/chains";
import { isNative, type Token, tokenKey } from "@/engine/tokens";

import { readClient } from "./clients";

/** A token the wallet holds, with its USD value when a price exists. */
export interface Holding {
  token: Token;
  raw: bigint;
  amount: number;
  usd: number | null;
}

const BALANCE_STALE_MS = 30_000;

async function readChainBalances(chainId: number, address: `0x${string}`, tokens: Token[]): Promise<Record<string, string>> {
  const client = readClient(chainId);
  const results = await Promise.all(
    tokens.map(async (t) => {
      try {
        const raw = isNative(t)
          ? await client.getBalance({ address })
          : await client.readContract({ address: t.address as `0x${string}`, abi: erc20Abi, functionName: "balanceOf", args: [address] });
        return [tokenKey(t), raw.toString()] as const;
      } catch {
        return [tokenKey(t), null] as const;
      }
    }),
  );
  return Object.fromEntries(results.filter((r): r is readonly [string, string] => r[1] !== null));
}

/** DefiLlama key for a token's USD price. WQIE is QIE; QUSDC is backed 1:1 by USDC (context/03 qusdc-stablecoin.md). */
export function priceKey(t: Token): string | null {
  const chain = chainById(t.chainId);
  const address = t.address.toLowerCase();
  if (isNative(t)) return chain.nativePriceKey;
  if (t.symbol === "WQIE") return "coingecko:qie";
  if (t.chainId === QIE_CHAIN_ID && address === QIE_CONTRACTS.qusdc.toLowerCase()) return "coingecko:usd-coin";
  // What QIE's bridge mints on QIE is backed 1:1 by the coin it locked on the other chain.
  if (t.chainId === QIE_CHAIN_ID && address === QIE_CONTRACTS.wbnb.toLowerCase()) return "coingecko:binancecoin";
  if (t.chainId === QIE_CHAIN_ID && address === QIE_CONTRACTS.wethBridged.toLowerCase()) return "coingecko:ethereum";
  if (t.chainId === QIE_CHAIN_ID && address === QIE_CONTRACTS.wusdcEth.toLowerCase()) return "coingecko:usd-coin";
  if (t.chainId === QIE_CHAIN_ID && address === QIE_CONTRACTS.wusdtEth.toLowerCase()) return "coingecko:tether";
  return chain.llamaChain ? `${chain.llamaChain}:${t.address}` : null;
}

async function fetchPrices(keys: string[], signal: AbortSignal): Promise<Record<string, number>> {
  if (keys.length === 0) return {};
  const response = await fetch("/api/prices", { method: "POST", body: JSON.stringify({ keys }), signal, headers: { "content-type": "application/json" } });
  if (!response.ok) return {};
  return ((await response.json()) as { prices: Record<string, number> }).prices;
}

/**
 * What the connected EVM wallet holds across every EVM chain (QIE included), ranked by USD: Abu's "rank the thing
 * you have first". One query per chain (a slow chain never holds up the others), refreshed every 30 s while visible.
 */
export function useEvmHoldings(address: `0x${string}` | undefined, tokens: Token[] | undefined) {
  const byChain = useMemo(() => {
    const map = new Map<number, Token[]>();
    for (const t of tokens ?? []) {
      if (!EVM_CHAINS.some((c) => c.id === t.chainId)) continue;
      map.set(t.chainId, [...(map.get(t.chainId) ?? []), t]);
    }
    return map;
  }, [tokens]);

  const chainQueries = useQueries({
    queries: EVM_CHAINS.map((chain) => ({
      queryKey: ["balances", chain.id, address, (byChain.get(chain.id) ?? []).length],
      queryFn: () => readChainBalances(chain.id, address as `0x${string}`, byChain.get(chain.id) ?? []),
      enabled: Boolean(address) && (byChain.get(chain.id)?.length ?? 0) > 0,
      staleTime: BALANCE_STALE_MS,
      refetchInterval: () => (typeof document !== "undefined" && document.visibilityState === "visible" ? BALANCE_STALE_MS : false),
    })),
  });

  const held = useMemo(() => {
    const out: Array<{ token: Token; raw: bigint }> = [];
    for (const [chainId, list] of byChain) {
      const data = chainQueries[EVM_CHAINS.findIndex((c) => c.id === chainId)]?.data;
      if (!data) continue;
      for (const t of list) {
        const raw = BigInt(data[tokenKey(t)] ?? "0");
        if (raw > 0n) out.push({ token: t, raw });
      }
    }
    return out;
  }, [byChain, chainQueries]);

  const keys = useMemo(() => [...new Set(held.map((h) => priceKey(h.token)).filter((k): k is string => Boolean(k)))].sort(), [held]);
  const priceQuery = useQuery({
    queryKey: ["prices", keys],
    queryFn: ({ signal }) => fetchPrices(keys, signal),
    enabled: keys.length > 0,
    staleTime: 60_000,
  });

  const holdings = useMemo<Holding[]>(() => {
    const prices = priceQuery.data ?? {};
    return held
      .map(({ token, raw }) => {
        const amount = Number(formatUnits(raw, token.decimals));
        const key = priceKey(token);
        const price = key ? prices[key] : undefined;
        return { token, raw, amount, usd: price === undefined ? null : amount * price };
      })
      .sort((a, b) => (b.usd ?? -1) - (a.usd ?? -1) || a.token.symbol.localeCompare(b.token.symbol));
  }, [held, priceQuery.data]);

  const loading = Boolean(address) && chainQueries.some((q) => q.isPending && q.fetchStatus !== "idle");
  /** Whether this token's balance was actually read (unread is never treated as zero, Hashi's rule). */
  const known = useCallback(
    (t: Token) => {
      const data = chainQueries[EVM_CHAINS.findIndex((c) => c.id === t.chainId)]?.data;
      return Boolean(data && tokenKey(t) in data);
    },
    [chainQueries],
  );
  return { holdings, loading, known, prices: priceQuery.data ?? {} };
}
