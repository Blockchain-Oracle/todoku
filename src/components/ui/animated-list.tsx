"use client";

import React, { type ReactElement, useEffect, useMemo, useState } from "react";

/**
 * Magic UI's Animated List (21st.dev dillionverma/animated-list), adapted: instead of revealing the items once and
 * wiping the list when it loops, it keeps a rolling window, so a feed of real deliveries keeps sliding in at the top
 * and the oldest row leaves at the bottom; `loop={false}` plays the items once and stops on the last ones. The entrance is a CSS animation (tw-animate-css), so the rows always end
 * in place even where JavaScript animation frames don't run (background tabs, screenshots); reduced motion shows the
 * window still.
 */

export interface AnimatedListProps {
  className?: string;
  children: React.ReactNode;
  /** Milliseconds between new rows. */
  delay?: number;
  /** Rows on screen at once. */
  visible?: number;
  /** Keep cycling through the items; `false` stops once the last item has come in. */
  loop?: boolean;
}

export const AnimatedList = React.memo(function AnimatedList({
  className,
  children,
  delay = 2200,
  visible = 4,
  loop = true,
}: AnimatedListProps) {
  const items = React.Children.toArray(children) as ReactElement[];
  const count = items.length;
  const window = Math.min(visible, count);
  const [step, setStep] = useState(window);

  const done = !loop && step >= count;

  useEffect(() => {
    if (count <= window || done) return;
    if (globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      // No motion: a looping list stays put; a replay jumps straight to where it ends.
      if (loop) return;
      const id = setTimeout(() => setStep(count), 0);
      return () => clearTimeout(id);
    }
    const id = setInterval(() => setStep((n) => (loop || n < count ? n + 1 : n)), delay);
    return () => clearInterval(id);
  }, [count, window, done, loop, delay]);

  // The newest row is `step - 1`; rows are keyed by their position in the endless sequence so a repeat re-enters.
  const shown = useMemo(() => {
    const out: { key: string; node: ReactElement; fresh: boolean }[] = [];
    for (let i = step - 1; i >= Math.max(0, step - window); i--) {
      out.push({ key: `${i}`, node: items[((i % count) + count) % count], fresh: i === step - 1 && step > window });
    }
    return out;
  }, [step, window, count, items]);

  return (
    <div className={`flex flex-col gap-2.5 ${className ?? ""}`}>
      {shown.map(({ key, node, fresh }) => (
        <div
          key={key}
          className={fresh ? "animate-in fade-in-0 slide-in-from-top-3 zoom-in-95 duration-500 motion-reduce:animate-none" : undefined}
        >
          {node}
        </div>
      ))}
    </div>
  );
});
