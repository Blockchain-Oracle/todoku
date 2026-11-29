import { ArrowRight } from "lucide-react";
import Link from "next/link";

import { TransferRows } from "@/features/explorer/list";
import { ExplorerStats } from "@/features/explorer/stats";
import type { LandingData } from "@/server/landing";

/** Live: the explorer's own numbers and the latest transfers, read from the server's records (the chains picture is the hero's). */
export function Live({ data }: { data: LandingData }) {
  const { totals, latest } = data;
  return (
    <section id="live" className="wrap scroll-mt-24 py-20 sm:py-28">
      <div className="flex flex-wrap items-end justify-between gap-6">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-muted-foreground">/ Live</p>
          <h2 className="mt-3 max-w-[20ch] font-display text-[2.4rem] font-bold leading-[0.95] tracking-[-0.045em] sm:text-[3.4rem]">
            Every transfer, <span className="text-second">in the open.</span>
          </h2>
        </div>
        <Link href="/explorer" className="group inline-flex h-12 items-center gap-2 rounded-full bg-card px-5 font-semibold ring-1 ring-border transition-colors hover:bg-secondary">
          Open the explorer
          <ArrowRight aria-hidden className="size-4 transition-transform group-hover:translate-x-0.5" />
        </Link>
      </div>
      <div className="mt-10 flex flex-col gap-4">
        <ExplorerStats
          totals={{ transfers: totals.transfers, delivered: totals.delivered, moved: totals.moved, qieDelivered: totals.qieDelivered, releaseMedian: totals.releaseMedian }}
        />
        {latest.length ? <TransferRows rows={latest} /> : null}
      </div>
    </section>
  );
}
