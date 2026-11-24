"use client";

import { useCallback, useEffect, useRef, useSyncExternalStore } from "react";

/**
 * A multi-step screen's step, kept in the URL (`?step=amount`) so the phone's back gesture (QIE Wallet's in-app
 * browser, Android) goes back a step instead of leaving the page and losing what was typed.
 *
 * It reads the address bar itself (no useSearchParams, so the page still renders on the server; the server and the
 * first client render show the first step) and writes it with the native history API, which Next keeps in sync.
 * Going forward pushes an entry; going back one step pops the entry this screen pushed, so the in-app Back and the
 * system gesture land in the same place. Anything else (a jump, a page opened straight on a later step) replaces.
 * A later step that can't show yet (no number typed after a refresh) is the screen's to handle: it shows the first.
 */

const EVENT = "todoku:step";

function subscribe(onChange: () => void) {
  window.addEventListener("popstate", onChange);
  window.addEventListener(EVENT, onChange);
  return () => {
    window.removeEventListener("popstate", onChange);
    window.removeEventListener(EVENT, onChange);
  };
}

const readStep = () => new URLSearchParams(window.location.search).get("step");

export function useStepParam<T extends string>(steps: readonly T[]) {
  const raw = useSyncExternalStore(subscribe, readStep, () => null);
  const step = (steps as readonly string[]).includes(raw ?? "") ? (raw as T) : steps[0];
  const index = steps.indexOf(step);

  // Entries this screen pushed that are still on the stack; the system back gesture pops them too.
  const pushed = useRef(0);
  const last = useRef(index);
  useEffect(() => {
    if (index < last.current) pushed.current = Math.max(0, pushed.current - (last.current - index));
    last.current = index;
  }, [index]);

  const go = useCallback(
    (next: T) => {
      const to = steps.indexOf(next);
      if (to === index) return;
      if (to === index - 1 && pushed.current > 0) {
        window.history.back();
        return;
      }
      const q = new URLSearchParams(window.location.search);
      if (to === 0) q.delete("step");
      else q.set("step", next);
      const query = q.toString();
      const url = `${window.location.pathname}${query ? `?${query}` : ""}`;
      if (to > index) {
        pushed.current += 1;
        window.history.pushState(null, "", url);
      } else window.history.replaceState(null, "", url);
      window.dispatchEvent(new Event(EVENT));
    },
    [steps, index],
  );

  return [step, go] as const;
}
