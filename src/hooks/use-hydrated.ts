"use client";

import { useSyncExternalStore } from "react";

const subscribe = () => () => {};

/**
 * False while React hydrates the server HTML, true after. A part of the page that depends on the wallet reads the
 * wallet only once this is true: the wallet can reconnect before a streamed part of the page hydrates, and the server
 * never knows the wallet, so reading it during hydration would mismatch the HTML.
 */
export function useHydrated() {
  return useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
}
