"use client";

import { useConnection as useWagmiConnection } from "wagmi";

import { useHydrated } from "./use-hydrated";

/**
 * wagmi's useConnection, read the way the server rendered it until hydration is done: the server never knows the
 * wallet, and the wallet can reconnect before a streamed part of the page hydrates, which would make React throw
 * the page's HTML away. After hydration it is wagmi's own value; nothing waits longer than one render.
 */
/** Local development only: view the app as this address (screenshots of signed-in screens without a passkey). */
const DEV_AS =
  process.env.NODE_ENV === "development" && process.env.NEXT_PUBLIC_DEV_AS_ADDRESS ? (process.env.NEXT_PUBLIC_DEV_AS_ADDRESS as `0x${string}`) : null;

/** Screenshots of the signed-out pages while the override is on: `localStorage["todoku:dev-signed-out"] = "1"`. */
function devSignedOut(): boolean {
  try {
    return typeof window !== "undefined" && window.localStorage.getItem("todoku:dev-signed-out") === "1";
  } catch {
    return false;
  }
}

export function useConnection(): ReturnType<typeof useWagmiConnection> {
  const connection = useWagmiConnection();
  const hydrated = useHydrated();
  if (DEV_AS && hydrated && !devSignedOut()) {
    return { ...connection, status: "connected", isConnected: true, isConnecting: false, isReconnecting: false, isDisconnected: false, address: DEV_AS, addresses: [DEV_AS], chainId: 1990 } as unknown as ReturnType<typeof useWagmiConnection>;
  }
  if (hydrated) return connection;
  return { ...connection, status: "disconnected", isConnected: false, isConnecting: false, isReconnecting: false, isDisconnected: true, address: undefined, addresses: undefined, chain: undefined, chainId: undefined, connector: undefined } as unknown as ReturnType<typeof useWagmiConnection>;
}
