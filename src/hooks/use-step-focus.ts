"use client";

import { useCallback, useRef } from "react";

/**
 * Focus for a screen that swaps its content step by step: the button that was pressed disappears with the old step,
 * so focus would fall back to the page. Put the returned ref on the step's container (keyed by step, tabIndex -1):
 * each new step after the first takes focus, unless something inside it already did (a field that focuses itself).
 */
export function useStepFocus() {
  const first = useRef(true);
  return useCallback((node: HTMLElement | null) => {
    if (!node) return;
    if (first.current) {
      first.current = false;
      return;
    }
    requestAnimationFrame(() => {
      if (!node.contains(document.activeElement)) node.focus({ preventScroll: true });
    });
  }, []);
}
