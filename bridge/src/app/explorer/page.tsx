import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ExplorerList } from "@/features/explorer/list";
import { ExplorerToolbar } from "@/features/explorer/toolbar";
import { formatAmount, formatUsd } from "@/lib/format";
import { getLedger, ledgerTotals, queryLedger, STATUSES } from "@/server/explorer";

export const metadata: Metadata = {
  title: "Explorer",
  description: "Every transfer through Todoku Bridge, live: what crossed into QIE and back out, each with its transactions.",
};

type Search = Record<string, string | string[] | undefined>;
const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

function seconds(s: number | null): string {
  if (s === null) return "—";
  return s < 120 ? `${s} s` : `${Math.round(s / 60)} min`;
}

/** Everyone's transfers, not one wallet's (that is Activity): read from the server's records, never from a browser. */
async function Ledger({ searchParams }: { searchParams: Promise<Search> }) {
  await connection();
  const [asked, ledger] = await Promise.all([searchParams, getLedger()]);
  const dir = one(asked.dir);
  const result = queryLedger(ledger.entries, {
    q: one(asked.q),
    dir: dir === "in" || dir === "out" ? dir : undefined,
    chain: Number(one(asked.chain)) || undefined,
    status: STATUSES.find((s) => s === one(asked.status)),
    page: Number(one(asked.page)) || 1,
  });
  const totals = ledgerTotals(ledger.entries);
  const stats = [
    { term: "Transfers", value: String(totals.transfers) },
    { term: "Moved", value: totals.moved ? formatUsd(totals.moved) : "$0" },
    { term: "QIE landed", value: totals.qieDelivered ? formatAmount(totals.qieDelivered) : "0" },
    { term: "Release time", value: seconds(totals.releaseMedian), hint: "Median, from the release signature to QIE landing" },
  ];

  return (
    <div className="flex flex-col gap-6">
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {stats.map((stat) => (
          <div key={stat.term} title={stat.hint} className="rounded-3xl bg-card p-4 ring-1 ring-border sm:p-5">
            <dt className="font-mono text-[11px] uppercase tracking-[0.08em] text-muted-foreground">{stat.term}</dt>
            <dd className="mt-1.5 truncate font-display text-[1.75rem] font-semibold tabular-nums tracking-[-0.03em] sm:mt-2 sm:text-[2.4rem]">{stat.value}</dd>
          </div>
        ))}
      </dl>
      {ledger.entries.length ? (
        <>
          <ExplorerToolbar chains={result.chains} statuses={result.statuses} counts={result.counts} />
          <ExplorerList rows={result.rows} total={result.total} page={result.page} pages={result.pages} pageSize={result.pageSize} />
        </>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-3xl bg-card p-5 ring-1 ring-border">
          <p className="text-muted-foreground">{ledger.live ? "No transfers yet. Be the first across." : "The list is off for a moment. Try again shortly."}</p>
          <Button asChild className="h-11 rounded-full px-5">
            <Link href="/">Bridge to QIE</Link>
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
      <Skeleton className="h-12 rounded-2xl" />
      <Skeleton className="h-64 rounded-3xl" />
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
