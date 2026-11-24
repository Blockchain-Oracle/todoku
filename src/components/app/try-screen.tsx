"use client";

import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Clock, Gift, RotateCcw, ShieldCheck, Sparkles } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { useConnection } from "@/hooks/use-connection";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { serviceById } from "@/config/services";
import { formatNaira } from "@/lib/format";
import { qieSymbol } from "@/lib/network";
import { demoLineQuery } from "@/lib/query-keys";

import { useConnectSheet } from "./connect-sheet";
import { OperatorLogo } from "./pay/operator-logo";
import { type ReviewRequest, ReviewSheet } from "./pay/review-sheet";
import { LoadError } from "./load-error";

/**
 * Try it from anywhere (C22, D28): judges and anyone without a Nigerian number gift ₦100 of airtime to the Todoku
 * demo line and watch a real delivery and a real release on QIE. On test deployments (VTpass sandbox) the three
 * test numbers show every outcome, including a refund from the escrow.
 */

const OUTCOME_COPY: Record<string, { icon: typeof Sparkles; body: string }> = {
  "Always delivers": { icon: Sparkles, body: "Watch it go to Delivered, then the release on QIE." },
  "Stays pending": { icon: Clock, body: "Watch Todoku keep asking the provider until it settles." },
  "Always fails": { icon: RotateCcw, body: "Watch the escrow send your money back in seconds." },
};

export function TryScreen() {
  const demo = useQuery(demoLineQuery());
  const { status } = useConnection();
  const { open } = useConnectSheet();
  const [review, setReview] = useState<ReviewRequest | null>(null);
  const [pending, setPending] = useState<ReviewRequest | null>(null);
  const shown = review ?? (status === "connected" ? pending : null);

  const start = (request: ReviewRequest) => {
    if (status !== "connected") {
      setPending(request);
      open();
      return;
    }
    setReview(request);
  };

  const line = demo.data?.line ?? null;
  const lineService = line ? serviceById(line.service.id) : null;
  const mtn = serviceById("ng-airtime-mtn");

  return (
    <div className="space-y-6 pb-4">
      <header className="space-y-2 pt-2">
        <h1 className="font-display text-4xl font-semibold leading-[0.95] tracking-[-0.04em]">Try it from anywhere</h1>
        <p className="text-[15px] text-muted-foreground">
          No Nigerian number needed. Gift airtime to the Todoku demo line, pay in {qieSymbol}, and watch it arrive. Your
          payment waits in the escrow on QIE and goes to Todoku only once the airtime is delivered.
        </p>
      </header>

      {demo.isPending ? (
        <Skeleton className="h-40 w-full rounded-[28px]" />
      ) : demo.isError ? (
        <LoadError onRetry={() => demo.refetch()} retrying={demo.isFetching}>
          The demo line didn’t load.
        </LoadError>
      ) : line && lineService ? (
        <section className="rounded-[28px] bg-wash p-5">
          <div className="flex items-center gap-3">
            <OperatorLogo name={line.service.shortName} logo={line.service.logo} className="size-12" />
            <div className="min-w-0 flex-1">
              <p className="font-semibold">Todoku demo line</p>
              <p className="amount text-sm text-muted-foreground">
                {line.service.shortName} •••• {line.last4} · {formatNaira(line.amountLocal)} airtime
              </p>
            </div>
            <Gift className="size-6 text-success-ink" />
          </div>
          <Button
            size="lg"
            className="mt-5 w-full"
            onClick={() =>
              start({ service: lineService, phone: "", amountLocal: line.amountLocal, demoLine: { last4: line.last4 } })
            }
          >
            Gift {formatNaira(line.amountLocal)} <ArrowRight className="size-4" />
          </Button>
        </section>
      ) : !demo.data?.sandbox ? (
        <section className="rounded-[28px] bg-wash p-5">
          <p className="font-semibold">The demo line opens with the live launch</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Meanwhile, every real order and refund is on the public scorecard.
          </p>
        </section>
      ) : null}

      <ol className="space-y-3">
        {[
          { icon: Gift, title: `You pay in ${qieSymbol}`, body: "One signature. The escrow swaps it on QIEDEX into an exact amount of QUSDC." },
          { icon: ShieldCheck, title: "The escrow holds it", body: "Todoku buys the airtime from the provider while the money waits on QIE." },
          { icon: Sparkles, title: "Delivered, or your money back", body: "Delivered: released to Todoku. Failed: back to your wallet, on QIE." },
        ].map((step, i) => (
          <li key={step.title} className="flex gap-3">
            <span className="grid size-9 shrink-0 place-items-center rounded-full border border-border text-sm font-semibold">
              {i + 1}
            </span>
            <div>
              <p className="font-semibold">{step.title}</p>
              <p className="text-sm text-muted-foreground">{step.body}</p>
            </div>
          </li>
        ))}
      </ol>

      {demo.data?.sandbox && mtn ? (
        <section className="space-y-3">
          <div>
            <h2 className="font-semibold">See every outcome</h2>
            <p className="text-sm text-muted-foreground">
              This deployment uses the provider’s test system, so these numbers always end the same way.
            </p>
          </div>
          <div className="grid gap-2 sm:grid-cols-3">
            {demo.data.sandboxOutcomes.map((o) => {
              const copy = OUTCOME_COPY[o.label] ?? { icon: Sparkles, body: "" };
              const Icon = copy.icon;
              return (
                <button
                  key={o.number}
                  type="button"
                  onClick={() => start({ service: mtn, phone: o.number, amountLocal: 100 })}
                  className="flex flex-col items-start gap-2 rounded-3xl border border-border p-4 text-left transition-colors hover:bg-muted"
                >
                  <Icon className="size-5 text-muted-foreground" />
                  <span className="font-semibold">{o.label}</span>
                  <span className="text-sm text-muted-foreground">{copy.body}</span>
                  <span className="amount mt-auto text-xs text-muted-foreground">MTN · {o.number}</span>
                </button>
              );
            })}
          </div>
        </section>
      ) : null}

      <div className="flex flex-wrap gap-2">
        <Button asChild variant="outline">
          <Link href="/scorecard">See the scorecard</Link>
        </Button>
        <Button asChild variant="ghost">
          <Link href="/app/orders">Your orders</Link>
        </Button>
      </div>

      <ReviewSheet
        request={shown}
        onOpenChange={(isOpen) => {
          if (isOpen) return;
          setReview(null);
          setPending(null);
        }}
      />
    </div>
  );
}

/** Home: one quiet line into the demo (only where there's something to try). */
export function TryCard() {
  const demo = useQuery(demoLineQuery());
  if (!demo.data?.line && !demo.data?.sandbox) return null;
  return (
    <Link
      href="/app/try"
      className="group flex items-center gap-3 rounded-[24px] border border-border bg-card px-4 py-3.5 transition-colors hover:bg-muted"
    >
      <span className="relative flex size-2.5 shrink-0">
        <span className="absolute inset-0 animate-ping rounded-full bg-live/60 motion-reduce:hidden" />
        <span className="relative size-2.5 rounded-full bg-live" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold">Watch one land</span>
        <span className="block truncate text-sm text-muted-foreground">
          {demo.data?.line ? `Gift ${formatNaira(demo.data.line.amountLocal)} to the Todoku demo line` : "See delivery and refunds with test numbers"}
        </span>
      </span>
      <ArrowRight className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
    </Link>
  );
}
