import { createPublicClient, fallback, http, type PublicClient } from "viem";

import { RPC_URLS, VIEM_CHAINS } from "@/config/evm";
import { QIE_CHAIN_ID } from "@/config/qie";

/**
 * Browser read clients per EVM chain on our own public RPCs (CORS-open, batched). Reads in the same tick fold into
 * one multicall; QIE has no canonical Multicall3, so it uses viem's deployless multicall (tested live,
 * context/bridge/07 §3.3), and it gets its own client so one failure never degrades the others (05 §2.1).
 */

const clients = new Map<number, PublicClient>();

export function readClient(chainId: number): PublicClient {
  const cached = clients.get(chainId);
  if (cached) return cached;
  const chain = VIEM_CHAINS[chainId];
  if (!chain) throw new Error(`No client for chain ${chainId}`);
  const client = createPublicClient({
    chain,
    transport: fallback((RPC_URLS[chainId] ?? []).map((url) => http(url, { batch: true, timeout: chainId === QIE_CHAIN_ID ? 4_000 : 8_000 }))),
    batch: { multicall: chainId === QIE_CHAIN_ID ? { deployless: true } : true },
  }) as PublicClient;
  clients.set(chainId, client);
  return client;
}
