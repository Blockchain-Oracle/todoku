"use client";

import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { ArrowRight, Bot, ChevronRight, Link2, RotateCw, Send } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import Link from "next/link";

import { Skeleton } from "@/components/ui/skeleton";
import { useConnection } from "@/hooks/use-connection";
import { useTestMode } from "@/hooks/use-test-mode";
import { formatNaira } from "@/lib/format";
import { historyQuery, pricesQuery } from "@/lib/query-keys";
import { cn } from "@/lib/utils";
import type { HistoryItem } from "@/server/orders/history";

import { BillTiles } from "./bill-kinds";
import { EmptyState } from "./empty-state";
import { OperatorLogo } from "./pay/operator-logo";

/**
 * Pay a bill: the five bills as tiles across the page, and beside them what helps you pay: the bills you paid before
 * (one tap to pay again), where your money waits while it's delivered, and the other ways to pay (send QIE to the
 * bill's own address, ask someone else, or ask your AI). Home never repeats this; it links here.
 */
export function PayScreen() {
  return (
    <div data-wide className="grid grid-cols-[minmax(0,1fr)] gap-8 pb-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] lg:items-start lg:gap-10">
      <div className="space-y-6">
        <header className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="font-display text-[2.1rem] font-semibold leading-none tracking-[-0.045em]">Pay a bill</h1>
            <p className="mt-2 text-muted-foreground">Pick one. The provider checks the price, then your QIE waits in an escrow until it arrives.</p>
          </div>
          <LiveRate />
        </header>
        <BillTiles />
      </div>
      <aside className="space-y-5 lg:sticky lg:top-8">
        <PayAgain />
        <MoneyPath />
        <OtherWays />
      </aside>
    </div>
  );
}

/** What ₦1,000 costs in QIE right now: the same naira rate and QIEDEX price the quote starts from. */
function LiveRate() {
  const prices = useQuery(pricesQuery());
  const qie = prices.data && prices.data.qieUsd > 0 ? 1000 / prices.data.ngnPerUsd / prices.data.qieUsd : null;
  return (
    <span className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-3.5 py-2 text-sm">
      <span className="relative flex size-2">
        <span className="absolute inline-flex size-full animate-ping rounded-full bg-live opacity-60" />
        <span className="relative inline-flex size-2 rounded-full bg-live" />
      </span>
      {qie ? (
        <span className="amount">
          <span className="font-semibold">₦1,000</span> <span className="text-muted-foreground">≈</span>{" "}
          <span className="font-semibold">{qie.toFixed(2)} QIE</span>
        </span>
      ) : (
        <Skeleton className="h-4 w-32" />
      )}
    </span>
  );
}

/** The last bills you paid, one per number, each one tap from paying again with the same details. */
function PayAgain() {
  const { address } = useConnection();
  const history = useInfiniteQuery(historyQuery(address, "all"));
  const seen = new Set<string>();
  const items: HistoryItem[] = [];
  for (const item of history.data?.pages[0]?.items ?? []) {
    const key = `${item.service.id}:${item.recipientLast4}`;
    if (seen.has(key) || item.demoLine) continue;
    seen.add(key);
    items.push(item);
    if (items.length === 3) break;
  }
  return (
    <section className="rounded-[28px] border border-border bg-card p-2">
      <div className="flex items-center justify-between px-4 pb-1 pt-3">
        <h2 className="font-semibold">Pay again</h2>
        {items.length ? (
          <Link href="/app/orders" className="text-sm font-semibold text-muted-foreground hover:text-foreground">
            Activity
          </Link>
        ) : null}
      </div>
      {history.isPending ? (
        <Skeleton className="m-2 h-24 rounded-2xl" />
      ) : items.length === 0 ? (
        <EmptyState
          framed={false}
          className="min-h-[200px]"
          icon={RotateCw}
          title="Nothing to pay again yet"
          body="Each bill you pay shows up here, ready to pay again in one tap."
        />
      ) : (
        <ul>
          {items.map((item) => (
            <li key={item.id}>
              <Link
                href={`/app/pay/${item.service.kind}?again=${item.id}`}
                className="group flex items-center gap-3 rounded-2xl px-3 py-2.5 transition-colors hover:bg-wash"
              >
                <OperatorLogo name={item.service.shortName} logo={item.service.logo} className="size-9" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold">
                    {item.service.shortName} {item.planName ?? item.kind}
                  </span>
                  <span className="amount block text-xs text-muted-foreground">•••• {item.recipientLast4}</span>
                </span>
                <span className="amount text-sm font-semibold">{formatNaira(item.amountLocal)}</span>
                <RotateCw className="size-3.5 text-muted-foreground transition-transform group-hover:rotate-90" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

const PATH = [
  {
    title: "You sign once",
    body: "QIE leaves your wallet; QIEDEX swaps it to the exact amount in the same transaction.",
  },
  {
    title: "The escrow holds it",
    body: "A contract on QIE mainnet, not Todoku, keeps it while the bill is delivered.",
  },
];
const ENDS = [
  { title: "Delivered", body: "It’s released to Todoku.", tone: "bg-live" },
  {
    title: "Failed",
    body: "It comes back to you by itself.",
    tone: "bg-refund",
  },
  {
    title: "Stuck for 24 hours",
    body: "You take it back yourself.",
    tone: "bg-muted-foreground",
  },
];

/** Where your money waits, as a short path with a pulse moving down it: the one picture that answers "is it safe?". */
function MoneyPath() {
  const reduce = useReducedMotion();
  return (
    <section className="rounded-[28px] bg-ink p-5 text-ink-foreground">
      <h2 className="font-semibold">Where your money waits</h2>
      <ol className="relative mt-4 space-y-4 pl-7">
        <span aria-hidden className="absolute bottom-2 left-[7px] top-2 w-px bg-white/15" />
        {reduce ? null : (
          <motion.span
            aria-hidden
            className="absolute left-[4px] size-[7px] rounded-full bg-live shadow-[0_0_12px_2px_rgb(255_106_51/0.7)]"
            initial={{ top: "0%" }}
            animate={{ top: ["2%", "96%"] }}
            transition={{
              duration: 3.2,
              repeat: Infinity,
              repeatDelay: 0.6,
              ease: "easeInOut",
            }}
          />
        )}
        {PATH.map((step) => (
          <li key={step.title} className="relative">
            <span aria-hidden className="absolute -left-7 top-1 size-[15px] rounded-full border-2 border-white/30 bg-ink" />
            <p className="text-sm font-semibold">{step.title}</p>
            <p className="text-[13px] text-ink-foreground/65">{step.body}</p>
          </li>
        ))}
        <li className="relative">
          <span aria-hidden className="absolute -left-7 top-1 size-[15px] rounded-full border-2 border-white/30 bg-ink" />
          <p className="text-sm font-semibold">Then one of three</p>
          <ul className="mt-2 space-y-1.5">
            {ENDS.map((end) => (
              <li key={end.title} className="flex items-start gap-2 text-[13px]">
                <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", end.tone)} />
                <span>
                  <span className="font-semibold">{end.title}:</span> <span className="text-ink-foreground/65">{end.body}</span>
                </span>
              </li>
            ))}
          </ul>
        </li>
      </ol>
      <Link
        href="/docs/guide/how-it-works"
        className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-ink-foreground/80 hover:text-ink-foreground"
      >
        How the escrow works <ArrowRight className="size-3.5" />
      </Link>
    </section>
  );
}

function OtherWays() {
  const testMode = useTestMode();
  const ways = [
    {
      href: "/app/ask",
      icon: Link2,
      title: "Ask someone to pay",
      body: "Send a link; they pay from their own wallet.",
    },
    {
      href: "/app/ai",
      icon: Bot,
      title: "From your AI",
      body: "Claude, ChatGPT or Codex prices it and shows the card.",
    },
    {
      href: "/docs/guide/review-and-pay",
      icon: Send,
      title: "Send QIE to the bill’s address",
      body: "On the review step: any wallet or exchange can pay it.",
    },
  ];
  return (
    <section className="space-y-3">
      <ul className="overflow-hidden rounded-[28px] border border-border bg-card">
        {ways.map(({ href, icon: Icon, title, body }) => (
          <li key={title} className="border-b border-border last:border-b-0">
            <Link href={href} className="group flex items-center gap-3 px-4 py-3.5 transition-colors hover:bg-wash">
              <span className="grid size-9 shrink-0 place-items-center rounded-full bg-wash">
                <Icon className="size-4" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold">{title}</span>
                <span className="block text-xs text-muted-foreground">{body}</span>
              </span>
              <ChevronRight className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
            </Link>
          </li>
        ))}
      </ul>
      {testMode ? (
        <p className="rounded-2xl bg-butter/60 px-4 py-3 text-[13px] leading-snug">
          <span className="font-semibold">Test mode.</span> Bills go through VTpass’s test system until live access opens. Airtime and data to{" "}
          <span className="amount font-semibold">0801 111 1111</span> deliver; your QIE and the escrow are real, on QIE mainnet.
        </p>
      ) : null}
    </section>
  );
}
