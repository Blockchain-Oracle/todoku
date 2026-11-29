import "server-only";

import { type Chain, createPublicClient, fallback, http, type PublicClient } from "viem";

import { RPC } from "@/config/constants";
import { RPC_URLS, VIEM_CHAINS } from "@/config/evm";
import { QIE_CHAIN_ID } from "@/config/qie";

/** One cached public client per chain (pattern: Todoku's src/server/chain/client.ts), HTTP only, batched. */
type ClientGlobals = { __bridgeClients?: Map<number, PublicClient> };
const globals = globalThis as unknown as ClientGlobals;


export function publicClient(chainId: number): PublicClient {
  globals.__bridgeClients ??= new Map();
  const cached = globals.__bridgeClients.get(chainId);
  if (cached) return cached;
  const chain: Chain | undefined = VIEM_CHAINS[chainId];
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
