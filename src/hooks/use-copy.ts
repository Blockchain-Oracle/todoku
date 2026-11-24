"use client";

import { useCallback, useRef, useState } from "react";
import { toast } from "sonner";

/**
 * Copy text with feedback that everyone gets: the button can show "Copied" for a moment (`copied`), and a toast says
 * it out loud (Sonner's region is announced politely). If the browser refuses (no permission, an old in-app browser),
 * the toast says so instead of a false "Copied".
 */
export function useCopy(timeoutMs = 1800) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const copy = useCallback(
    async (text: string, what = "Link") => {
      try {
        await navigator.clipboard.writeText(text);
        setCopied(true);
        toast.success(`${what} copied`);
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(() => setCopied(false), timeoutMs);
        return true;
      } catch {
        toast.error(`Couldn’t copy. Press and hold to copy it instead.`);
        return false;
      }
    },
    [timeoutMs],
  );

  return { copy, copied };
}
