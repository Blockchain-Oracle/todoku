import { createPublicClient, fallback, http, type PublicClient } from "viem";

import { activeChain, activeNetwork, activeRpcUrls } from "./network";

/**
 * Read client for the active QIE network: HTTP only (QIE has no public WebSocket), batched JSON-RPC, and a
 * fallback across the network's public nodes.
 */
type ChainGlobals = { __todokuPublicClient?: { network: string; client: PublicClient } };
const globals = globalThis as unknown as ChainGlobals;

export function publicClient(): PublicClient {
  const network = activeNetwork();
  if (globals.__todokuPublicClient?.network !== network) {
    const client = createPublicClient({
      chain: activeChain(),
      transport: fallback(
        activeRpcUrls().map((url) => http(url, { batch: true, timeout: 15_000, retryCount: 1 })),
        { rank: false },
      ),
    }) as PublicClient;
    globals.__todokuPublicClient = { network, client };
  }
  return globals.__todokuPublicClient.client;
}

/** A client pinned to one node: the indexer reads head and logs from the same node within a tick. */
export function pinnedClient(url: string): PublicClient {
  return createPublicClient({ chain: activeChain(), transport: http(url, { timeout: 15_000 }) }) as PublicClient;
}
