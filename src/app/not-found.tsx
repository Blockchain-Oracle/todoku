import { ArrowRight, Check, RotateCcw, X } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { LostPath } from "@/components/site/lost-path";
import { Wordmark } from "@/components/site/wordmark";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Page not found" };

/**
 * A page that didn't arrive, told the way Todoku tells a bill that didn't: as a receipt. 届く (todoku) is "to arrive";
 * 届かない (todokanai) is "didn't arrive". The escrow's promise holds here too: nothing was spent, and everything comes
 * back. Then the ways on.
 */
export default function NotFound() {
  return (
    <>
      <header className="wrap flex h-16 items-center">
        <Link href="/" aria-label="Todoku home" className="flex min-h-11 items-center">
          <Wordmark />
        </Link>
      </header>
      <main
        id="main"
        tabIndex={-1}
        className="wrap grid flex-1 items-center gap-12 py-10 outline-none md:grid-cols-[minmax(0,1fr)_minmax(0,25rem)] md:gap-16 md:py-16"
      >
        <div className="max-w-xl">
          <p className="font-mono text-[11px] uppercase tracking-[0.1em] text-muted-foreground">
            404 ·{" "}
            <span lang="ja" translate="no" className="normal-case tracking-normal text-foreground">
              届かない
            </span>{" "}
            · didn’t arrive
          </p>
          <h1 className="mt-4 font-display text-[2.8rem] font-semibold leading-[0.95] tracking-[-0.05em] text-balance sm:text-[4rem]">
            This page <span className="text-second">didn’t arrive.</span>
          </h1>
          <p className="mt-5 max-w-[46ch] text-lg leading-relaxed text-muted-foreground text-pretty">
            On Todoku, money only moves once a bill arrives, and comes back by itself when it doesn’t. Your click got the same
            deal: nothing was spent, and here’s the way back.
          </p>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <Button asChild size="lg">
              <Link href="/app">
                Pay a bill <ArrowRight className="size-4" />
              </Link>
            </Button>
            <Button asChild size="lg" variant="outline">
              <Link href="/">Go to the home page</Link>
            </Button>
          </div>
          <p className="mt-6 text-[13px] text-muted-foreground">
            Looking for a receipt or an order? Open it from{" "}
            <Link href="/app/orders" className="font-semibold text-foreground underline-offset-4 hover:underline">
              your orders
            </Link>
            , or search{" "}
            <Link href="/docs" className="font-semibold text-foreground underline-offset-4 hover:underline">
              the docs
            </Link>
            .
          </p>
        </div>

        <UndeliveredReceipt />
      </main>
    </>
  );
}

function Tear() {
  return (
    <div className="relative -mx-6 my-5 flex items-center" aria-hidden>
      <span className="absolute left-0 size-6 -translate-x-1/2 rounded-full bg-background" />
      <div className="mx-5 w-full border-t-2 border-dashed border-border" />
      <span className="absolute right-0 size-6 translate-x-1/2 rounded-full bg-background" />
    </div>
  );
}

const STEPS = [
  { title: "Requested", body: "Your browser asked for this address", mark: "done" },
  { title: "Looked everywhere", body: "The site, the app and every docs page", mark: "done" },
  { title: "Not delivered", body: "Nothing lives at this address", mark: "failed" },
  { title: "Sent back", body: "In full. Pick a way on", mark: "back" },
] as const;

const DELAY = ["delay-300", "delay-500", "delay-700", "delay-1000"] as const;

/** The receipt of the click: ₦0, not delivered, sent back, in the same ticket as a real order's receipt. */
function UndeliveredReceipt() {
  return (
    <article
      aria-label="What happened to this link"
      className="relative w-full overflow-hidden rounded-[30px] border border-border bg-card text-card-foreground shadow-[0_24px_48px_-32px_rgb(22_22_23/0.35)] animate-in fade-in-0 zoom-in-95 duration-500 md:rotate-[1.5deg]"
    >
      <div className="px-6 pb-6 pt-6">
        <div className="flex items-center justify-between gap-3">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-refund-surface px-3 py-1.5 text-sm font-semibold text-refund animate-in zoom-in-75 delay-200 duration-500 fill-mode-backwards">
            <RotateCcw className="size-4" />
            Not delivered
          </span>
          <span className="font-mono text-[11px] uppercase tracking-[0.08em] text-muted-foreground">Todoku receipt</span>
        </div>

        <div className="mt-6">
          <p className="amount font-display text-[3.1rem] font-semibold leading-none tracking-[-0.055em]">₦0</p>
          <p className="mt-2 text-sm text-muted-foreground">Spent on this link</p>
        </div>

        <Tear />

        <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-4">
          <div className="min-w-0">
            <p className="font-mono text-[10.5px] uppercase tracking-[0.08em] text-muted-foreground">Asked for</p>
            <LostPath className="mt-1 block truncate font-mono text-sm font-semibold" />
          </div>
          <div className="text-right">
            <p className="font-mono text-[10.5px] uppercase tracking-[0.08em] text-muted-foreground">Status</p>
            <p className="amount mt-1 font-semibold">404</p>
          </div>
        </div>

        <Tear />

        <ol className="space-y-0">
          {STEPS.map((step, i) => (
            <li
              key={step.title}
              className={cn("relative flex gap-3 pb-4 last:pb-0 animate-in fade-in-0 slide-in-from-bottom-1 duration-500 fill-mode-backwards", DELAY[i])}
            >
              {i < STEPS.length - 1 ? <span aria-hidden className="absolute left-[11px] top-6 h-[calc(100%-1.25rem)] w-px bg-border" /> : null}
              <span
                aria-hidden
                className={cn(
                  "relative grid size-6 shrink-0 place-items-center rounded-full",
                  step.mark === "done" && "bg-foreground text-background",
                  step.mark === "failed" && "bg-destructive/12 text-destructive ring-1 ring-destructive/30",
                  step.mark === "back" && "bg-refund-surface text-refund",
                )}
              >
                {step.mark === "done" ? <Check className="size-3.5" /> : step.mark === "failed" ? <X className="size-3.5" /> : <RotateCcw className="size-3.5" />}
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-semibold">{step.title}</span>
                <span className="block text-sm text-muted-foreground">{step.body}</span>
              </span>
            </li>
          ))}
        </ol>
      </div>
    </article>
  );
}
