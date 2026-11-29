import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { FlowStage } from "@/features/explorer/flow-stage";
import { ExplorerList } from "@/features/explorer/list";
import { ExplorerStats } from "@/features/explorer/stats";
import { ExplorerToolbar } from "@/features/explorer/toolbar";
import { formatAmount } from "@/lib/format";
import { getLedger, ledgerTotals, queryLedger, STATUSES } from "@/server/explorer";

export const metadata: Metadata = {
  title: "Explorer",
  description: "Every transfer through Todoku Bridge, live: what crossed into QIE and back out, each with its transactions.",
};

type Search = Record<string, string | string[] | undefined>;
const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

/** Everyone's transfers, not one wallet's (that is Activity): read from the server's records, never from a browser. */
async function Ledger({ searchParams }: { searchParams: Promise<Search> }) {
  await connection();
  const [asked, ledger] = await Promise.all([searchParams, getLedger()]);
  const dir = one(asked.dir);
  const result = queryLedger(ledger.entries, {
    q: one(asked.q),
    dir: dir === "in" || dir === "out" || dir === "local" ? dir : undefined,
    chain: Number(one(asked.chain)) || undefined,
    status: STATUSES.find((s) => s === one(asked.status)),
    page: Number(one(asked.page)) || 1,
  });
  const totals = ledgerTotals(ledger.entries);
  return (
    <div className="flex flex-col gap-6">
      <ExplorerStats totals={{ transfers: totals.transfers, delivered: totals.delivered, moved: totals.moved, qieDelivered: totals.qieDelivered, releaseMedian: totals.releaseMedian }} />
      <FlowStage chains={totals.chains} landed={`${formatAmount(totals.qieDelivered)} landed`} />
      {ledger.entries.length ? (
        <>
          <ExplorerToolbar chains={result.chains} statuses={result.statuses} counts={result.counts} />
          <ExplorerList rows={result.rows} total={result.total} page={result.page} pages={result.pages} pageSize={result.pageSize} />
        </>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-3xl bg-card p-5 ring-1 ring-border">
          <p className="text-muted-foreground">{ledger.live ? "No transfers yet. Be the first across." : "The list is off for a moment. Try again shortly."}</p>
          <Button asChild className="h-11 rounded-full px-5">
            <Link href="/app">Bridge to QIE</Link>
          </Button>
        </div>
      )}
    </div>
  );
}

function LedgerSkeleton() {
  return (
    <div className="flex flex-col gap-6">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-[6.75rem] rounded-3xl" />
        ))}
      </div>
      <Skeleton className="h-[24rem] rounded-[2rem]" />
      <Skeleton className="h-12 rounded-2xl" />
    </div>
  );
}

export default function ExplorerPage({ searchParams }: PageProps<"/explorer">) {
  return (
    <section className="wrap flex flex-col gap-5 py-10 lg:py-16">
      <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-muted-foreground">/ Explorer</p>
      <h1 className="mb-3 font-display text-[2.6rem] font-bold leading-[0.95] tracking-[-0.045em] sm:text-6xl">
        Every transfer, <span className="text-second">live.</span>
      </h1>
      <Suspense fallback={<LedgerSkeleton />}>
        <Ledger searchParams={searchParams} />
      </Suspense>
    </section>
  );
}
