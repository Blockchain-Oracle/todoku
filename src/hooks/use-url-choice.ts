"use client";

import { useCallback, useSyncExternalStore } from "react";

/**
 * One choice kept in the URL (`?tab=review`) so a refresh, Back or a shared link opens the same view. Reads the
 * address bar itself (no useSearchParams, so the page still renders on the server with the first choice) and
 * replaces the entry rather than adding one: switching tabs is not a step to go back through.
 */
const EVENT = "todoku:url-choice";

function subscribe(onChange: () => void) {
  window.addEventListener("popstate", onChange);
  window.addEventListener(EVENT, onChange);
  return () => {
    window.removeEventListener("popstate", onChange);
    window.removeEventListener(EVENT, onChange);
  };
}

export function useUrlChoice<T extends string>(key: string, choices: readonly T[]) {
  const raw = useSyncExternalStore(
    subscribe,
    () => new URLSearchParams(window.location.search).get(key),
    () => null,
  );
  const value = (choices as readonly string[]).includes(raw ?? "") ? (raw as T) : choices[0];

  const set = useCallback(
    (next: string) => {
      if (!(choices as readonly string[]).includes(next)) return;
      const q = new URLSearchParams(window.location.search);
      if (next === choices[0]) q.delete(key);
      else q.set(key, next);
      const query = q.toString();
      window.history.replaceState(null, "", `${window.location.pathname}${query ? `?${query}` : ""}`);
      window.dispatchEvent(new Event(EVENT));
    },
    [key, choices],
  );

  return [value, set] as const;
}
