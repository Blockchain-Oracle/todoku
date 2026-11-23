"use client";

import { motion, useReducedMotion } from "motion/react";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

/**
 * A slow horizontal marquee: the motion technique from 21st.dev serafimcloud/marquee (translate the doubled track
 * from 0 to −50%), taking any children instead of outlined text, with faded edges in the page colour. Reduced motion
 * shows the row still.
 */
export function Marquee({
  children,
  duration = 40,
  className,
  label,
}: {
  children: ReactNode;
  /** Seconds for one loop. */
  duration?: number;
  className?: string;
  /** What the row lists, for screen readers. */
  label: string;
}) {
  const reduced = useReducedMotion();
  return (
    <div className={cn("relative overflow-hidden", className)} aria-label={label} role="region">
      <div className="pointer-events-none absolute inset-y-0 left-0 z-10 w-16 bg-gradient-to-r from-background to-transparent sm:w-28" />
      <div className="pointer-events-none absolute inset-y-0 right-0 z-10 w-16 bg-gradient-to-l from-background to-transparent sm:w-28" />
      <motion.div
        className="flex w-max"
        animate={reduced ? undefined : { x: ["0%", "-50%"] }}
        transition={{ repeat: Number.POSITIVE_INFINITY, ease: "linear", duration }}
      >
        <div className="flex shrink-0 items-center">{children}</div>
        <div className="flex shrink-0 items-center" aria-hidden>
          {children}
        </div>
      </motion.div>
    </div>
  );
}
