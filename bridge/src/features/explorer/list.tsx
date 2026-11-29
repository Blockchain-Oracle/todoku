"use client";

import { ArrowRight, ChevronLeft, ChevronRight } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect } from "react";

import { TokenLogo } from "@/components/ui/token-logo";
import { findChain } from "@/engine/chains";
import { useNow } from "@/hooks/use-now";
import { cn } from "@/lib/utils";

import type { RowSide, TransferRowView } from "./row";
import { STATUS } from "./status";

const REFRESH_MS = 30_000;

function when(at: number, now: number) {
  const d = new Date(at);
  const time = d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  return { time, day: new Date(now).toDateString() === d.toDateString() ? "Today" : d.toLocaleDateString("en-GB", { day: "numeric", month: "short" }) };
}

/** One side: the token with its chain badged on, the amount, the chain under it. */
function Side({ side }: { side: RowSide }) {
  return (
    <span className="flex min-w-0 items-center gap-2">
      <TokenLogo logo={side.logo} symbol={side.symbol} chain={findChain(side.chainId)} size={30} wrapped={side.wrapped} />
      <span className="flex min-w-0 flex-col">
        <span className="truncate text-[0.9375rem] font-medium tabular-nums leading-tight sm:text-base">
          {side.amount ? `${side.estimate ? "≈ " : ""}${side.amount}` : "—"} {side.symbol}
        </span>
        <span className="truncate text-xs text-muted-foreground">{findChain(side.chainId)?.name}</span>
      </span>
    </span>
  );
}

/** Public rows: anyone's transfer, so its status is plain (never "sign now"). */
export function TransferRows({ rows, className }: { rows: TransferRowView[]; className?: string }) {
  const now = useNow(REFRESH_MS);
  return (
    <ol className={cn("@container divide-y divide-border overflow-hidden rounded-3xl bg-card ring-1 ring-border", className)}>
      {rows.map((row) => {
        const status = STATUS[row.status];
        const at = when(row.at, now);
        return (
          <li key={row.id}>
            <Link
              href={`/t/${row.id}`}
              className="grid grid-cols-1 items-center gap-x-4 gap-y-2.5 px-4 py-3.5 transition-colors hover:bg-secondary/50 sm:px-5 @2xl:grid-cols-[minmax(0,1fr)_1.5rem_minmax(0,1fr)_8.5rem_4.5rem] @5xl:grid-cols-[minmax(0,15rem)_1.5rem_minmax(0,15rem)_minmax(0,1fr)_8.5rem_4.5rem]"
            >
              <span className="flex min-w-0 items-center gap-2 @2xl:contents">
                <Side side={row.from} />
                <ArrowRight aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
                <Side side={row.to} />
                <span className="hidden truncate font-mono text-[11px] uppercase tracking-[0.06em] text-muted-foreground @5xl:block">{row.route}</span>
              </span>
              <span className="flex items-center justify-between gap-3 pl-[2.375rem] @2xl:contents">
                <span className="flex items-center gap-1.5 text-sm font-medium @2xl:justify-start">
                  <span aria-hidden className={cn("size-2 rounded-full", status.dot, row.status === "pending" && "animate-pulse")} />
                  {status.label}
                </span>
                <span className="flex items-baseline gap-1.5 font-mono text-xs tabular-nums text-muted-foreground @2xl:flex-col @2xl:items-end @2xl:gap-0">
                  <span>{at.time}</span>
                  <span>{at.day}</span>
                </span>
              </span>
            </Link>
          </li>
        );
      })}
    </ol>
  );
}

function pageNumbers(page: number, pages: number): number[] {
  const wanted = new Set([1, pages, page - 1, page, page + 1].filter((n) => n >= 1 && n <= pages));
  const sorted = [...wanted].sort((a, b) => a - b);
  return sorted.flatMap((n, i) => (i > 0 && n - (sorted[i - 1] ?? n) > 1 ? [-n, n] : [n]));
}

/** One page of everyone's transfers, newest first; the page re-reads the records every 30 s, keeping the filters. */
export function ExplorerList({ rows, total, page, pages, pageSize }: { rows: TransferRowView[]; total: number; page: number; pages: number; pageSize: number }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();

  useEffect(() => {
    const id = setInterval(() => router.refresh(), REFRESH_MS);
    return () => clearInterval(id);
  }, [router]);

  const href = (n: number) => {
    const search = new URLSearchParams(params.toString());
    if (n > 1) search.set("page", String(n));
    else search.delete("page");
    const query = search.toString();
    return (query ? `${pathname}?${query}` : pathname) as Route;
  };
  const first = (page - 1) * pageSize + 1;

  if (rows.length === 0) return <p className="rounded-3xl bg-card p-6 text-muted-foreground ring-1 ring-border">No transfer matches that. Try another search or filter.</p>;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-3 px-1 font-mono text-xs text-muted-foreground">
        <span>
          {first}–{first + rows.length - 1} of {total}
        </span>
        <span className="flex items-center gap-1.5">
          <span aria-hidden className="size-1.5 animate-pulse rounded-full bg-success-ink" />
          Live
        </span>
      </div>
      <TransferRows rows={rows} />
      {pages > 1 ? (
        <nav aria-label="Pages" className="flex items-center justify-center gap-1.5 pt-2">
          <Link
            href={href(Math.max(1, page - 1))}
            scroll={false}
            aria-label="Previous page"
            aria-disabled={page === 1}
            className={cn("grid size-10 place-items-center rounded-full bg-secondary", page === 1 && "pointer-events-none opacity-40")}
          >
            <ChevronLeft aria-hidden className="size-4" />
          </Link>
          {pageNumbers(page, pages).map((n) =>
            n < 0 ? (
              <span key={`gap-${-n}`} className="px-1 text-muted-foreground">
                …
              </span>
            ) : (
              <Link
                key={n}
                href={href(n)}
                scroll={false}
                aria-current={n === page ? "page" : undefined}
                className={cn("grid h-10 min-w-10 place-items-center rounded-full px-3 font-mono text-sm tabular-nums", n === page ? "bg-foreground text-background" : "bg-secondary hover:bg-secondary/70")}
              >
                {n}
              </Link>
            ),
          )}
          <Link
            href={href(Math.min(pages, page + 1))}
            scroll={false}
            aria-label="Next page"
            aria-disabled={page === pages}
            className={cn("grid size-10 place-items-center rounded-full bg-secondary", page === pages && "pointer-events-none opacity-40")}
          >
            <ChevronRight aria-hidden className="size-4" />
          </Link>
        </nav>
      ) : null}
    </div>
  );
}
