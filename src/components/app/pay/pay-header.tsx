"use client";

import { ArrowLeft, Store } from "lucide-react";
import { type ReactNode, Suspense } from "react";

import { SaleModeFromUrl, useSaleMode } from "./sale-mode";

/**
 * Back and the screen's title, shared by every pay screen; `aside` holds a link like "Find a token". While an
 * agent sells (`?sale=1`), a chip says so: the price is the agent price and the receipt carries the shop.
 */
export function PayHeader({ title, onBack, aside }: { title: string; onBack: () => void; aside?: ReactNode }) {
  const sale = useSaleMode();
  return (
    <header className="flex items-center gap-2 pt-1">
      <Suspense fallback={null}>
        <SaleModeFromUrl />
      </Suspense>
      <button
        type="button"
        onClick={onBack}
        aria-label="Back"
        className="grid size-11 shrink-0 place-items-center rounded-full border border-border bg-card transition-colors hover:bg-muted"
      >
        <ArrowLeft className="size-5" />
      </button>
      <h1 className="ml-1 font-display text-[1.85rem] font-semibold leading-none tracking-[-0.045em]">{title}</h1>
      {sale ? (
        <span className="inline-flex items-center gap-1 rounded-full bg-primary px-2.5 py-1 text-xs font-semibold text-primary-foreground">
          <Store className="size-3.5" /> Sale
        </span>
      ) : null}
      {aside ? <div className="ml-auto">{aside}</div> : null}
    </header>
  );
}
