"use client";

import NumberFlow from "@number-flow/react";
import { ArrowLeftRight, CircleDollarSign, Timer } from "lucide-react";
import type { ReactNode } from "react";

import { LogoImage } from "@/components/ui/token-logo";

export interface ExplorerTotals {
  transfers: number;
  delivered: number;
  moved: number;
  qieDelivered: number;
  releaseMedian: number | null;
}

function Tile({ term, icon, children, note }: { term: string; icon: ReactNode; children: ReactNode; note?: string }) {
  return (
    <div className="flex flex-col justify-between gap-3 rounded-3xl bg-card p-4 ring-1 ring-border sm:p-5">
      <div className="flex items-center justify-between gap-2">
        <dt className="font-mono text-[11px] uppercase tracking-[0.08em] text-muted-foreground">{term}</dt>
        <span className="grid size-8 place-items-center rounded-full bg-secondary text-foreground/70">{icon}</span>
      </div>
      <dd className="flex flex-col">
        <span className="truncate font-display text-[1.75rem] font-semibold leading-none tracking-[-0.03em] sm:text-[2.4rem]">{children}</span>
        {note ? <span className="mt-1.5 truncate text-xs text-muted-foreground">{note}</span> : null}
      </dd>
    </div>
  );
}

/** The explorer's four numbers; moved and landed count delivered transfers only. They roll up when they change. */
export function ExplorerStats({ totals }: { totals: ExplorerTotals }) {
  const release = totals.releaseMedian;
  return (
    <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      <Tile term="Transfers" icon={<ArrowLeftRight aria-hidden className="size-4" />} note={`${totals.delivered} delivered`}>
        <NumberFlow value={totals.transfers} />
      </Tile>
      <Tile term="Moved" icon={<CircleDollarSign aria-hidden className="size-4" />} note="Delivered only">
        <NumberFlow locales="en-US" value={totals.moved} format={{ style: "currency", currency: "USD", maximumFractionDigits: totals.moved < 100 ? 2 : 0 }} />
      </Tile>
      <Tile term="QIE landed" icon={<LogoImage src="/tokens/qie.webp" symbol="QIE" size={22} />} note="Native, on QIE">
        <NumberFlow locales="en-US" value={totals.qieDelivered} format={{ maximumFractionDigits: totals.qieDelivered < 10 ? 2 : 0 }} />
      </Tile>
      <Tile term="Release" icon={<Timer aria-hidden className="size-4" />} note="Median time">
        {release === null ? "—" : <NumberFlow value={release < 120 ? release : Math.round(release / 60)} suffix={release < 120 ? " s" : " min"} />}
      </Tile>
    </dl>
  );
}
