"use client";

import Link from "next/link";
import type { ReactNode } from "react";

import { LogoImage, TokenLogo } from "@/components/ui/token-logo";
import { findChain } from "@/engine/chains";
import { cn } from "@/lib/utils";

import { chainCode, type RowSide, type TransferRowView } from "./row";

export function ago(at: number, now: number) {
  const minutes = Math.max(0, Math.round((now - at) / 60_000));
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  return `${Math.round(hours / 24)} d ago`;
}

/** A transfer's status (the explorer's words); only the sender is told it's their turn. */
export function ticketStatus(row: TransferRowView, mine?: boolean): { text: string; className: string; pulse?: boolean } {
  if (row.cancelled) return { text: "Cancelled · nothing sent", className: "bg-secondary text-muted-foreground" };
  if (row.waitingOnSender && mine) return { text: "Your turn to sign", className: "bg-warning text-warning-foreground" };
  switch (row.status) {
    case "done":
      return { text: "Delivered", className: "bg-mint text-success-ink" };
    case "refunded":
      return { text: "Refunded", className: "bg-sky text-refund" };
    case "waiting":
      return { text: "Waiting on the sender", className: "bg-butter text-foreground" };
    default:
      return { text: "In progress", className: "bg-butter text-foreground", pulse: true };
  }
}

/** One end of the trip: the chain as a big code, then what left or lands there. */
function End({ side, label, align = "left", big }: { side: RowSide; label: string; align?: "left" | "right"; big?: boolean }) {
  return (
    <div className={cn("flex min-w-0 flex-col gap-1", align === "right" && "items-end text-right")}>
      <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-muted-foreground">
        {label} · {findChain(side.chainId)?.name}
      </span>
      <span className={cn("flex items-center gap-2.5", align === "right" && "flex-row-reverse")}>
        <LogoImage src={findChain(side.chainId)?.logo} symbol={findChain(side.chainId)?.name ?? "?"} size={big ? 44 : 34} className="shrink-0 rounded-full" />
        <span className={cn("font-display font-bold leading-none tracking-[-0.04em]", big ? "text-[2.75rem] sm:text-[3.5rem]" : "text-[2rem] sm:text-[2.4rem]")}>{chainCode(side.chainId)}</span>
      </span>
      <span className={cn("flex min-w-0 items-center gap-1.5 text-sm", align === "right" && "flex-row-reverse")}>
        <TokenLogo logo={side.logo} symbol={side.symbol} size={22} wrapped={side.wrapped} />
        <span className="truncate font-mono tabular-nums">
          {side.amount ? `${side.estimate ? "≈ " : ""}${side.amount}` : "—"} {side.symbol}
        </span>
      </span>
    </div>
  );
}

/** The flight path between the two codes: a dashed line with the bridge's arc riding on it. */
function Path() {
  return (
    <div aria-hidden className="relative flex min-w-10 flex-1 items-center self-center pt-3">
      <span className="h-px w-full border-t-2 border-dashed border-border" />
      <svg viewBox="0 0 56 22" className="absolute left-1/2 top-1/2 w-12 -translate-x-1/2 -translate-y-[60%] text-live">
        <path d="M2 19C14 3 42 3 54 19" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
        <path d="M47 15.5l7 3.5-6.5 3" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </div>
  );
}

/**
 * One transfer as a ticket (Todoku, 届く: "to arrive"): the trip from code to code with the amounts, the route, and a
 * torn-off stub with the status, the time and the next action. Sits beside the trip when there's room, under it on a
 * phone. With `href` the whole ticket opens it; `action` (Continue) sits above that link.
 */
export function Ticket({
  row,
  now,
  href,
  mine,
  action,
  big,
}: {
  row: TransferRowView;
  now: number;
  href?: string;
  mine?: boolean;
  action?: ReactNode;
  big?: boolean;
}) {
  const status = ticketStatus(row, mine);
  return (
    <div className="@container relative">
      <div className="relative grid rounded-[28px] bg-card ring-1 ring-border transition-shadow @xl:grid-cols-[minmax(0,1fr)_13rem] has-[a.ticket-link:hover]:shadow-[0_18px_40px_-28px_rgba(22,22,23,0.35)]">
        {href ? <Link href={href} aria-label={`Open transfer: ${row.from.amount ?? ""} ${row.from.symbol} to ${row.to.symbol}`} className="ticket-link absolute inset-0 z-0 rounded-[28px]" /> : null}

        <div className="flex flex-col gap-4 p-5 sm:p-6">
          <div className="flex items-start gap-3">
            <End side={row.from} label="From" big={big} />
            <Path />
            <End side={row.to} label="To" align="right" big={big} />
          </div>
          <p className="font-mono text-[10px] uppercase tracking-[0.1em] text-muted-foreground">{row.route}</p>
        </div>

        {/* The stub: torn off along a perforation, with a notch cut at each end. */}
        <div className="relative flex flex-col justify-between gap-3 border-t-2 border-dashed border-border p-5 sm:p-6 @xl:border-l-2 @xl:border-t-0">
          <span aria-hidden className="pointer-events-none absolute -left-3.5 -top-3.5 size-7 rounded-full bg-background" />
          <span aria-hidden className="pointer-events-none absolute -right-3.5 -top-3.5 size-7 rounded-full bg-background @xl:-bottom-3.5 @xl:-left-3.5 @xl:right-auto @xl:top-auto" />
          <div className="flex flex-col gap-2">
            <span className={cn("inline-flex w-fit items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold", status.className)}>
              {status.pulse ? <span aria-hidden className="size-1.5 animate-pulse rounded-full bg-live" /> : null}
              {status.text}
            </span>
            <span className="font-mono text-xs text-muted-foreground">
              {new Date(row.at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })} · {ago(row.at, now)}
            </span>
          </div>
          {action ? <div className="relative z-10">{action}</div> : null}
        </div>
      </div>
    </div>
  );
}
