import { ArrowRight, CheckCircle2, ExternalLink, Gift, TriangleAlert } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";

import { OperatorLogo } from "@/components/app/pay/operator-logo";
import { TrendChart } from "@/components/scorecard/trend-chart";
import { Skeleton } from "@/components/ui/skeleton";
import { SCORECARD } from "@/config/constants";
import { formatDuration, formatNaira, formatPercent } from "@/lib/format";
import { cn } from "@/lib/utils";
import { type Scorecard, scorecard } from "@/server/scorecard";

/**
 * The public scorecard (C9): delivered or refunded, how fast, per service, checked against the escrow's own events
 * on QIE: one verdict first, then the figures and a per-service table. Numbers are recomputed at most once a minute.
 */

export const metadata: Metadata = {
  title: "Scorecard",
  description:
    "How often Todoku orders arrive, how fast, and how fast money comes back when they don’t, checked against the escrow contract on QIE.",
};

export default function ScorecardPage() {
  return (
    <div className="wrap space-y-8 pb-16 pt-6">
      <header className="max-w-2xl space-y-3">
        <h1 className="font-display text-4xl font-semibold tracking-[-0.04em] md:text-5xl">Scorecard</h1>
        <p className="text-lg text-muted-foreground">
          Every order paid on Todoku in the last {SCORECARD.trendDays} days: delivered, or the money back. Counted from our
          records and checked against the escrow contract on QIE.
        </p>
        <a href="#how-to-read" className="inline-block text-sm font-semibold underline-offset-4 hover:underline">
          How to read this
        </a>
      </header>
      <Suspense fallback={<BodySkeleton />}>
        <ScorecardBody />
      </Suspense>
      <TryIt />
      <HowToRead />
    </div>
  );
}

const updated = new Intl.DateTimeFormat("en-NG", { hour: "numeric", minute: "2-digit", timeZone: "Africa/Lagos" });

async function ScorecardBody() {
  // Request time only: the build has no database. The numbers are still cached for a minute (`scorecard()`).
  await connection();
  const s = await scorecard();
  const finished = s.totals.delivered + s.totals.refunded + s.totals.reclaimed;
  return (
    <>
      <Verdict s={s} finished={finished} />

      <section aria-label="Key numbers" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Delivered" value={formatPercent(s.totals.deliveredRate)} note={`${s.totals.delivered} of ${finished} finished`} />
        <Stat
          label="Time to deliver"
          value={formatDuration(s.times.deliverP50)}
          note={s.times.deliverP90 !== null ? `9 in 10 within ${formatDuration(s.times.deliverP90)}` : "Median, after payment lands"}
        />
        <Stat
          label="Time to refund"
          value={formatDuration(s.times.refundP50)}
          note={`Reference: ${s.referenceMedianRefundHours} h (AbaPay on Celo)`}
        />
        <Stat
          label="Orders paid"
          value={String(s.totals.paid)}
          note={s.totals.volumeLocal ? `${formatNaira(s.totals.volumeLocal)} delivered` : "Nothing delivered yet"}
        />
      </section>

      <section className="rounded-[28px] border border-border bg-card p-5">
        <h2 className="mb-4 font-semibold">Last {s.windowDays} days</h2>
        <TrendChart points={s.trend} />
      </section>

      <section className="rounded-[28px] border border-border bg-card">
        <h2 className="px-5 pt-5 font-semibold">By service</h2>
        {s.services.length === 0 ? (
          <p className="px-5 pb-5 pt-1 text-sm text-muted-foreground">No orders in this window yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="mt-3 w-full min-w-[520px] text-left text-sm tabular-nums">
              <thead className="text-muted-foreground">
                <tr className="border-y border-border bg-muted/50">
                  <th className="px-5 py-2.5 font-medium">Service</th>
                  <th className="px-3 py-2.5 text-right font-medium">Orders</th>
                  <th className="px-3 py-2.5 font-medium">Delivered</th>
                  <th className="px-5 py-2.5 text-right font-medium">Time to deliver</th>
                </tr>
              </thead>
              <tbody>
                {s.services.map((row) => (
                  <tr key={row.id} className="border-b border-border last:border-0">
                    <td className="px-5 py-3">
                      <span className="flex items-center gap-2.5 font-semibold">
                        <OperatorLogo name={row.name} logo={row.logo} className="size-7" />
                        {row.name}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-right">{row.orders}</td>
                    <td className="px-3 py-3">
                      <span className="flex items-center gap-2">
                        <Meter share={row.deliveredRate} />
                        <span>{formatPercent(row.deliveredRate)}</span>
                      </span>
                    </td>
                    <td className="px-5 py-3 text-right">{formatDuration(row.deliverP50)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <Proof s={s} />
      <p className="text-xs text-muted-foreground">Updated {updated.format(new Date(s.at))} (Lagos time).</p>
    </>
  );
}

function Verdict({ s, finished }: { s: Scorecard; finished: number }) {
  const stuck = !s.reconciliation.matches;
  return (
    <section
      className={cn(
        "flex items-start gap-3 rounded-3xl p-5",
        stuck ? "bg-warning text-warning-foreground" : "bg-success text-success-foreground",
      )}
    >
      {stuck ? <TriangleAlert className="mt-0.5 size-5 shrink-0" /> : <CheckCircle2 className="mt-0.5 size-5 shrink-0" />}
      <div>
        <p className="font-semibold">
          {stuck
            ? "Our records are catching up with the escrow"
            : finished === 0
              ? "No finished orders yet in this window"
              : "Every finished order ended where it should: delivered, or the money back with the payer"}
        </p>
        <p className="text-sm opacity-80">
          {s.totals.inProgress > 0
            ? `${s.totals.inProgress} on the way right now. `
            : ""}
          Money waits in the escrow until delivery; if it fails, the contract returns it.
        </p>
      </div>
    </section>
  );
}

function Stat({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <div className="rounded-3xl bg-wash p-4">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="mt-1 font-display text-[2.1rem] font-semibold leading-none tracking-[-0.045em] tabular-nums">{value}</p>
      <p className="mt-1 text-xs text-muted-foreground">{note}</p>
    </div>
  );
}

/** Four segments, filled by share. */
function Meter({ share }: { share: number | null }) {
  const filled = share === null ? 0 : Math.round(share * 4);
  return (
    <span className="flex gap-0.5" aria-hidden>
      {[0, 1, 2, 3].map((i) => (
        <span key={i} className={cn("h-2 w-3 rounded-[2px]", i < filled ? "bg-chart-delivered" : "bg-muted")} />
      ))}
    </span>
  );
}

function Proof({ s }: { s: Scorecard }) {
  const r = s.reconciliation;
  return (
    <section className="grid gap-3 md:grid-cols-2">
      <div className="rounded-[28px] border border-border bg-card p-5">
        <h2 className="font-semibold">Checked against the escrow</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          The escrow contract emits an event every time it releases, refunds or returns money. Our records must match them.
        </p>
        <dl className="mt-3 grid grid-cols-3 gap-2 text-center text-sm tabular-nums">
          {(["released", "refunded", "reclaimed"] as const).map((k) => (
            <div key={k} className="rounded-2xl bg-wash p-2.5">
              <dt className="text-xs text-muted-foreground">
                {k === "released" ? "Released" : k === "refunded" ? "Refunded" : "Taken back"}
              </dt>
              <dd className="font-semibold">
                {r.chain[k]}
                {r.db[k] !== r.chain[k] ? <span className="text-destructive"> / {r.db[k]}</span> : null}
              </dd>
            </div>
          ))}
        </dl>
        <p className="mt-3 flex items-center gap-1.5 text-sm font-medium">
          {r.matches ? (
            <CheckCircle2 className="size-4 text-success-ink" />
          ) : (
            <TriangleAlert className="size-4 text-warning-foreground" />
          )}
          {r.matches ? "Every event matches our records." : "Some events are still being processed."}
        </p>
        {r.escrowUrl ? (
          <a
            href={r.escrowUrl}
            target="_blank"
            rel="noreferrer"
            className="mt-3 inline-flex items-center gap-1 text-sm font-semibold underline-offset-4 hover:underline"
          >
            See the escrow on the QIE explorer <ExternalLink className="size-3.5" />
          </a>
        ) : null}
      </div>
      <div className="rounded-[28px] border border-border bg-card p-5">
        <h2 className="font-semibold">Naira rate on QIE</h2>
        {s.feed ? (
          <>
            <p className="mt-1 font-display text-[2.1rem] font-semibold leading-none tracking-[-0.045em] tabular-nums">
              {formatNaira(s.feed.ngnPerUsd)} <span className="text-base font-semibold text-muted-foreground">per $1</span>
            </p>
            <p className="mt-1 text-sm text-muted-foreground">
              Round {s.feed.round}, published {formatDuration((Date.parse(s.at) - Date.parse(s.feed.updatedAt)) / 1000)} ago.
              The rate every Todoku price uses, readable by any app on QIE.
            </p>
            <a
              href={s.feed.url}
              target="_blank"
              rel="noreferrer"
              className="mt-3 inline-flex items-center gap-1 text-sm font-semibold underline-offset-4 hover:underline"
            >
              See the feed contract <ExternalLink className="size-3.5" />
            </a>
          </>
        ) : (
          <p className="mt-1 text-sm text-muted-foreground">The feed publishes its first round once it is deployed.</p>
        )}
      </div>
    </section>
  );
}

/** C22: from the numbers to trying it, with no Nigerian number needed. */
function TryIt() {
  return (
    <Link
      href="/app/try"
      className="flex items-center gap-4 rounded-3xl border border-border p-5 transition-colors hover:bg-muted"
    >
      <span className="grid size-11 shrink-0 place-items-center rounded-full bg-wash">
        <Gift className="size-5 text-success-ink" />
      </span>
      <span className="flex-1">
        <span className="block font-semibold">Try it yourself, from anywhere</span>
        <span className="block text-sm text-muted-foreground">
          Gift ₦100 of airtime to the Todoku demo line with QIE and watch your own order join these numbers.
        </span>
      </span>
      <ArrowRight className="size-5 text-muted-foreground" />
    </Link>
  );
}

function HowToRead() {
  return (
    <section id="how-to-read" className="scroll-mt-24 space-y-3 rounded-3xl bg-wash p-5 text-sm">
      <h2 className="text-base font-semibold">How to read this</h2>
      <ul className="space-y-2 text-muted-foreground">
        <li>
          <span className="font-semibold text-foreground">Delivered</span> is the share of finished orders that arrived.
          The rest came back to the payer: refunded by the escrow, or taken back by the payer after the waiting time.
        </li>
        <li>
          <span className="font-semibold text-foreground">Time to deliver</span> runs from the moment the payment lands on QIE
          to the moment the provider confirms delivery. <span className="font-semibold text-foreground">Time to refund</span>{" "}
          runs to the refund transaction. Both are medians; &ldquo;9 in 10&rdquo; is the 90th percentile.
        </li>
        <li>
          <span className="font-semibold text-foreground">The reference</span> is AbaPay’s median refund time on Celo,
          1.4 hours, which we measured from its contract’s events. It is there to show what &ldquo;fast&rdquo; means.
        </li>
        <li>No phone, meter or card number is shown here, only counts, times and amounts.</li>
        <li>
          Every rule behind these numbers is in the docs:{" "}
          <Link href="/docs/trust/scorecard" className="font-semibold text-foreground underline underline-offset-4">
            how the scorecard is counted
          </Link>
          .
        </li>
      </ul>
    </section>
  );
}

function BodySkeleton() {
  return (
    <div className="space-y-6" aria-hidden>
      <Skeleton className="h-20 w-full rounded-3xl" />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-28 rounded-3xl" />
        ))}
      </div>
      <Skeleton className="h-64 w-full rounded-3xl" />
      <Skeleton className="h-48 w-full rounded-3xl" />
    </div>
  );
}
