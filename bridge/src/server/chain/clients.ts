import "server-only";

import { type Chain, createPublicClient, fallback, http, type PublicClient } from "viem";
import { bsc, mainnet } from "viem/chains";

import { RPC } from "@/config/constants";
import { RPC_URLS } from "@/config/evm";
import { QIE_CHAIN_ID, qieMainnet } from "@/config/qie";

/** One cached public client per chain (pattern: Todoku's src/server/chain/client.ts), HTTP only, batched. */
type ClientGlobals = { __bridgeClients?: Map<number, PublicClient> };
const globals = globalThis as unknown as ClientGlobals;

const CHAINS: Record<number, Chain> = { 1: mainnet, 56: bsc, [QIE_CHAIN_ID]: qieMainnet };

export function publicClient(chainId: number): PublicClient {
  globals.__bridgeClients ??= new Map();
  const cached = globals.__bridgeClients.get(chainId);
  if (cached) return cached;
  const chain = CHAINS[chainId];
  const urls = RPC_URLS[chainId];
  if (!chain || !urls) throw new Error(`No RPC for chain ${chainId}`);
  const timeout = chainId === QIE_CHAIN_ID ? RPC.qieTimeoutMs : RPC.otherTimeoutMs;
  const client = createPublicClient({
    chain,
    transport: fallback(urls.map((url) => http(url, { batch: true, timeout })), { rank: false }),
    batch: { multicall: chainId === QIE_CHAIN_ID ? { deployless: true } : true },
  }) as PublicClient;
  globals.__bridgeClients.set(chainId, client);
  return client;
}
