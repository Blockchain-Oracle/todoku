"use client";

import { ArrowUpRight, ShieldCheck } from "lucide-react";

import { OperatorLogo } from "@/components/app/pay/operator-logo";
import { AnimatedList } from "@/components/ui/animated-list";
import { useNow } from "@/hooks/use-now";
import { formatNaira, shortAddress } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { EscrowSnapshot, Outcome } from "@/server/landing";

/**
 * The hero's proof (Column's "real product under the headline", Refero c6aa4bd5; Payrun's paid pills): the last
 * orders that finished on the escrow slide in as a live ledger, and the escrow contract sits over it with what it
 * holds this minute. Everything here is read from the database; nothing is staged.
 */

function ago(iso: string, now: number): string {
  if (!now) return "";
  const s = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  if (s < 60) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h} h ago`;
  return `${Math.round(h / 24)} days ago`;
}

function seconds(n: number | null): string {
  if (n === null) return "";
  if (n < 90) return `${n} s`;
  return `${Math.round(n / 60)} min`;
}

const KIND: Record<string, string> = { airtime: "airtime", data: "data", electricity: "token", tv: "subscription", exam: "PIN" };

function Row({ item, now }: { item: Outcome; now: number }) {
  const delivered = item.outcome === "delivered";
  return (
    <div className="flex items-center gap-3 rounded-2xl border border-border bg-card px-3.5 py-3 shadow-[0_1px_0_rgb(22_22_23/0.04)]">
      <OperatorLogo name={item.service.name} logo={item.service.logo} className="size-9" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-[15px] font-semibold tracking-[-0.01em]">
          {item.service.name} {KIND[item.service.kind] ?? ""}
        </p>
        <p className="truncate font-mono text-[11px] text-muted-foreground">
          {delivered ? "Delivered" : "Refunded"} in {seconds(item.seconds)}
          {now ? ` · ${ago(item.finishedAt, now)}` : ""}
        </p>
      </div>
      <div className="flex flex-col items-end gap-1">
        <span className="amount font-display text-base font-semibold tracking-[-0.03em]">{formatNaira(item.amountLocal)}</span>
        {item.txUrl ? (
          <a
            href={item.txUrl}
            target="_blank"
            rel="noreferrer"
            className={cn(
              "inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[11px] font-semibold",
              delivered ? "bg-success text-success-ink" : "bg-refund-surface text-refund",
            )}
          >
            On QIE <ArrowUpRight className="size-3" />
          </a>
        ) : (
          <span
            className={cn(
              "rounded-full px-2 py-0.5 text-[11px] font-semibold",
              delivered ? "bg-success text-success-ink" : "bg-refund-surface text-refund",
            )}
          >
            {delivered ? "Delivered" : "Refunded"}
          </span>
        )}
      </div>
    </div>
  );
}

export function ProofScene({
  outcomes,
  escrow,
  network,
}: {
  outcomes: Outcome[];
  escrow: EscrowSnapshot;
  network: "mainnet" | "testnet";
}) {
  const now = useNow(30_000);
  return (
    <div className="relative pb-24 sm:pb-20">
      <div className="rounded-[28px] bg-mint/70 p-3 sm:p-4">
        <div className="mb-3 flex items-center justify-between px-1">
          <p className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.08em] text-muted-foreground">
            <span className="relative flex size-2">
              <span className="absolute inset-0 animate-ping rounded-full bg-live/60 motion-reduce:hidden" />
              <span className="relative size-2 rounded-full bg-live" />
            </span>
            Just finished on QIE {network === "testnet" ? "testnet" : ""}
          </p>
          <a href="/scorecard" className="hidden font-mono text-[11px] uppercase sm:inline tracking-[0.08em] text-muted-foreground hover:text-foreground">
            Scorecard →
          </a>
        </div>
        {outcomes.length ? (
          <div className="h-[19.5rem] overflow-hidden [mask-image:linear-gradient(to_bottom,black_80%,transparent)]">
            {/* A replay of the last finished orders that ends in the present: it starts on the oldest four and the
                newer ones slide in on top until the newest sits first, then it stops. */}
            <AnimatedList visible={4} delay={2600} loop={false}>
              {[...outcomes].reverse().map((item, i) => (
                <Row key={i} item={item} now={now} />
              ))}
            </AnimatedList>
          </div>
        ) : (
          <div className="grid h-[19.5rem] place-items-center rounded-2xl border border-dashed border-border px-6 text-center">
            <p className="max-w-[22rem] text-sm text-muted-foreground">
              Every bill paid on Todoku shows up here the moment it lands, or the moment its money goes back.
            </p>
          </div>
        )}
      </div>

      <div className="absolute -bottom-2 left-3 right-10 rounded-[22px] bg-ink p-4 text-ink-foreground shadow-[0_24px_48px_-20px_rgb(22_22_23/0.55)] sm:left-[-1.5rem] sm:right-auto sm:w-[19rem]">
        <div className="flex items-center justify-between gap-2">
          <p className="flex items-center gap-1.5 text-sm font-semibold">
            <ShieldCheck className="size-4 text-success-ink" /> Todoku escrow
          </p>
          {escrow.url && escrow.address ? (
            <a
              href={escrow.url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-0.5 font-mono text-[11px] opacity-75 hover:opacity-100"
            >
              {shortAddress(escrow.address)} <ArrowUpRight className="size-3" />
            </a>
          ) : (
            <span className="font-mono text-[11px] opacity-60">QIE mainnet</span>
          )}
        </div>
        <p className="mt-3 text-xs opacity-70">Holding right now</p>
        <p className="amount font-display text-3xl font-semibold tracking-[-0.04em]">{formatNaira(escrow.heldLocal)}</p>
        <p className="mt-1 text-xs opacity-70">
          {escrow.heldOrders === 1 ? "for 1 bill on its way" : `for ${escrow.heldOrders} bills on their way`}. Released only on
          delivery.
        </p>
      </div>
    </div>
  );
}

export function ProofSceneSkeleton() {
  return (
    <div className="relative pb-24 sm:pb-20" aria-hidden>
      <div className="h-[23rem] rounded-[28px] border border-border bg-background/60" />
    </div>
  );
}
