"use client";

import { useConnection as useWagmiConnection } from "wagmi";

import { useHydrated } from "./use-hydrated";

/**
 * wagmi's useConnection, read the way the server rendered it until hydration is done: the server never knows the
 * wallet, and the wallet can reconnect before a streamed part of the page hydrates, which would make React throw
 * the page's HTML away. After hydration it is wagmi's own value; nothing waits longer than one render.
 */
export function useConnection(): ReturnType<typeof useWagmiConnection> {
  const connection = useWagmiConnection();
  const hydrated = useHydrated();
  if (hydrated) return connection;
  return { ...connection, status: "disconnected", isConnected: false, isConnecting: false, isReconnecting: false, isDisconnected: true, address: undefined, addresses: undefined, chain: undefined, chainId: undefined, connector: undefined } as unknown as ReturnType<typeof useWagmiConnection>;
}
