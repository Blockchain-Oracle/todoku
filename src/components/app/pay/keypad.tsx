"use client";

import { Delete } from "lucide-react";

/**
 * A 4×3 number pad for amounts on phones (Fuse's amount screen, Refero 858e208b): no system keyboard covering the
 * amount, big thumb targets. "00" instead of a decimal point, because naira amounts are whole.
 */

const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "00", "0", "back"] as const;

export function Keypad({ onKey }: { onKey: (key: (typeof KEYS)[number]) => void }) {
  return (
    <div className="grid grid-cols-3 gap-1" role="group" aria-label="Number pad">
      {KEYS.map((key) => (
        <button
          key={key}
          type="button"
          onClick={() => {
            onKey(key);
            if (typeof navigator !== "undefined" && "vibrate" in navigator) navigator.vibrate?.(8);
          }}
          aria-label={key === "back" ? "Delete" : key}
          className="grid h-14 place-items-center rounded-[18px] font-display text-[1.65rem] font-medium tracking-[-0.02em] transition-colors select-none hover:bg-card active:scale-95 active:bg-card"
        >
          {key === "back" ? <Delete className="size-6" /> : key}
        </button>
      ))}
    </div>
  );
}

export type KeypadKey = (typeof KEYS)[number];

/** Applies a key press to a whole-naira amount string, capped at `maxDigits`. */
export function applyKey(current: string, key: KeypadKey, maxDigits = 6): string {
  if (key === "back") return current.slice(0, -1);
  const next = (current + key).replace(/^0+/, "");
  return next.length > maxDigits ? current : next;
}
