import { createPublicClient, fallback, http, type PublicClient } from "viem";

import { QIE_RPC_URLS, qieMainnet } from "@/config/chain";

/**
 * Read client for QIE mainnet: HTTP only (QIE has no public WebSocket), batched JSON-RPC, and a fallback across
 * all five public nodes.
 */
type ChainGlobals = { __todokuPublicClient?: PublicClient };
const globals = globalThis as unknown as ChainGlobals;

export function publicClient(): PublicClient {
  if (!globals.__todokuPublicClient) {
    globals.__todokuPublicClient = createPublicClient({
      chain: qieMainnet,
      transport: fallback(
        QIE_RPC_URLS.map((url) => http(url, { batch: true, timeout: 15_000, retryCount: 1 })),
        { rank: false },
      ),
    }) as PublicClient;
  }
  return globals.__todokuPublicClient;
}

/** A client pinned to one node: the indexer reads head and logs from the same node within a tick. */
export function pinnedClient(url: string): PublicClient {
  return createPublicClient({ chain: qieMainnet, transport: http(url, { timeout: 15_000 }) }) as PublicClient;
}
