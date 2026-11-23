"use client";

import { ArrowUpRight, Check, RotateCcw, ShieldCheck } from "lucide-react";
import Link from "next/link";

import { OperatorLogo } from "@/components/app/pay/operator-logo";
import { Marquee } from "@/components/ui/marquee";
import { useNow } from "@/hooks/use-now";
import { formatNaira, shortAddress } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { EscrowSnapshot, Outcome } from "@/server/landing";

/**
 * Under the hero, the real thing: what the escrow holds this minute, and the last bills that finished on it, each
 * delivered or refunded, scrolling past. Everything is read from the database; the strip stays away until there
 * is something to show.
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

function took(n: number | null): string {
  if (n === null) return "";
  return n < 90 ? ` in ${n} s` : ` in ${Math.round(n / 60)} min`;
}

const KIND: Record<string, string> = { airtime: "airtime", data: "data", electricity: "token", tv: "subscription", exam: "PIN" };

function Pill({ item, now }: { item: Outcome; now: number }) {
  const delivered = item.outcome === "delivered";
  const body = (
    <>
      <OperatorLogo name={item.service.name} logo={item.service.logo} className="size-7" />
      <span className="text-sm font-semibold">
        {item.service.name} {KIND[item.service.kind] ?? ""} · <span className="amount">{formatNaira(item.amountLocal)}</span>
      </span>
      <span
        className={cn(
          "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold",
          delivered ? "bg-success text-success-ink" : "bg-refund-surface text-refund",
        )}
      >
        {delivered ? <Check className="size-3" /> : <RotateCcw className="size-3" />}
        {delivered ? "Delivered" : "Refunded"}
        {took(item.seconds)}
      </span>
      {now ? <span className="font-mono text-[11px] text-muted-foreground">{ago(item.finishedAt, now)}</span> : null}
      {item.txUrl ? <ArrowUpRight className="size-3.5 text-muted-foreground" /> : null}
    </>
  );
  const cls = "mr-3 flex shrink-0 items-center gap-2.5 rounded-full border border-border bg-card py-1.5 pl-1.5 pr-3.5";
  return item.txUrl ? (
    <a href={item.txUrl} target="_blank" rel="noreferrer" className={cn(cls, "transition-colors hover:bg-muted")}>
      {body}
    </a>
  ) : (
    <span className={cls}>{body}</span>
  );
}

export function LiveStrip({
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
    <div className="flex flex-col gap-3 rounded-[28px] border border-border bg-background/70 p-2 backdrop-blur-sm lg:flex-row lg:items-center">
      <div className="flex shrink-0 items-center gap-3 rounded-[22px] bg-ink px-4 py-3 text-ink-foreground lg:w-[23rem]">
        <ShieldCheck className="size-5 shrink-0 text-[#5bc18a]" />
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-2 whitespace-nowrap font-mono text-[10.5px] uppercase tracking-[0.08em] text-ink-foreground/60">
            <span className="relative flex size-1.5">
              <span className="absolute inset-0 animate-ping rounded-full bg-live/70 motion-reduce:hidden" />
              <span className="relative size-1.5 rounded-full bg-live" />
            </span>
            Live on QIE {network === "testnet" ? "testnet" : ""}
          </p>
          <p className="text-sm sm:truncate">
            Escrow holds <span className="amount font-display text-base font-semibold">{formatNaira(escrow.heldLocal)}</span>
            {escrow.heldOrders ? ` for ${escrow.heldOrders} ${escrow.heldOrders === 1 ? "bill" : "bills"} on the way` : " right now"}
          </p>
        </div>
        {escrow.url && escrow.address ? (
          <a href={escrow.url} target="_blank" rel="noreferrer" className="shrink-0 font-mono text-[11px] text-ink-foreground/70 hover:text-ink-foreground">
            {shortAddress(escrow.address)} ↗
          </a>
        ) : null}
      </div>
      {outcomes.length ? (
        <Marquee label="Bills that just finished on QIE" duration={Math.max(30, outcomes.length * 6)} className="min-w-0 flex-1 py-1">
          {outcomes.map((item, i) => (
            <Pill key={i} item={item} now={now} />
          ))}
        </Marquee>
      ) : (
        <p className="flex-1 px-3 text-sm text-muted-foreground">Every bill paid on Todoku appears here the moment it lands, or the moment its money goes back.</p>
      )}
      <Link
        href="/scorecard"
        className="hidden shrink-0 items-center gap-1 rounded-full px-4 py-2 text-sm font-semibold transition-colors hover:bg-card lg:inline-flex"
      >
        Scorecard <ArrowUpRight className="size-4" />
      </Link>
    </div>
  );
}
