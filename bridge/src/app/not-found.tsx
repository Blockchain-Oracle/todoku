import { Check, X } from "lucide-react";
import Link from "next/link";

import { LostPath } from "@/components/site/lost-path";
import { SiteFooter } from "@/components/site/site-footer";
import { SiteHeader } from "@/components/site/site-header";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * A 404 told as a transfer ticket: the link left this browser and found no lane on the other side. Like a transfer
 * Relay can't fill, nothing moved: no money, no fee. Then the two ways on (the card, or everyone's transfers).
 */
export default function NotFound() {
  return (
    <>
      <SiteHeader />
      <main id="main" className="wrap grid flex-1 items-center gap-12 py-14 lg:grid-cols-[minmax(0,1fr)_minmax(0,30rem)] lg:gap-16 lg:py-20">
        <div className="flex flex-col items-start gap-5">
          <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-muted-foreground">/ 404 · lost in transit</p>
          <h1 className="font-display text-[2.8rem] font-bold leading-[0.95] tracking-[-0.045em] sm:text-6xl">
            No lane <span className="text-second">goes here.</span>
          </h1>
          <p className="max-w-[44ch] text-muted-foreground">
            This link left your browser and found nothing on the other side. Like a transfer no router can fill, nothing moved:
            no money, no fee. A transfer&apos;s own link starts with /t/.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button asChild className="h-12 rounded-full px-6">
              <Link href="/app">Open the bridge</Link>
            </Button>
            <Button asChild variant="secondary" className="h-12 rounded-full px-6">
              <Link href="/explorer">Every transfer</Link>
            </Button>
          </div>
        </div>

        <LostTicket />
      </main>
      <SiteFooter />
    </>
  );
}

/** The bridge's own transfer ticket, for a trip that never found a lane. */
function LostTicket() {
  return (
    <div className="@container relative animate-in fade-in-0 zoom-in-95 duration-500 lg:-rotate-[1.5deg]">
      <div className="relative grid rounded-[28px] bg-card ring-1 ring-border shadow-[0_24px_48px_-32px_rgb(22_22_23/0.35)]">
        <div className="flex flex-col gap-5 p-5 sm:p-6">
          <div className="flex items-start gap-3">
            <End label="From · here" code="YOU" note={<LostPath className="truncate font-mono text-sm" />} />
            <BrokenPath />
            <End label="To · nowhere" code="???" note={<span className="whitespace-nowrap font-mono text-sm text-muted-foreground">no token</span>} align="right" faded />
          </div>
          <p className="font-mono text-[10px] uppercase tracking-[0.1em] text-muted-foreground">No lane · no router · no fee</p>
        </div>

        {/* The stub: torn off along a perforation, with a notch cut at each end. */}
        <div className="relative flex flex-col gap-4 border-t-2 border-dashed border-border p-5 sm:p-6">
          <span aria-hidden className="pointer-events-none absolute -left-3.5 -top-3.5 size-7 rounded-full bg-background" />
          <span aria-hidden className="pointer-events-none absolute -right-3.5 -top-3.5 size-7 rounded-full bg-background" />
          <div className="flex items-center justify-between gap-3">
            <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-sky px-2.5 py-1 text-xs font-semibold text-refund animate-in zoom-in-75 delay-200 duration-500 fill-mode-backwards">
              Nothing moved
            </span>
            <span className="font-mono text-xs text-muted-foreground">404 · just now</span>
          </div>
          <ol className="space-y-3">
            <Leg i={0} done title="Left your browser" />
            <Leg i={1} title="No lane goes here" />
            <Leg i={2} idle title="Lands nowhere" />
          </ol>
        </div>
      </div>
    </div>
  );
}

function End({ label, code, note, align = "left", faded }: { label: string; code: string; note: React.ReactNode; align?: "left" | "right"; faded?: boolean }) {
  return (
    <div className={cn("flex min-w-0 flex-col gap-1", align === "right" && "items-end text-right")}>
      <span className="whitespace-nowrap font-mono text-[10px] uppercase tracking-[0.1em] text-muted-foreground">{label}</span>
      <span className={cn("font-display text-[2.4rem] font-bold leading-none tracking-[-0.04em] sm:text-[3rem]", faded && "text-muted-foreground/60")}>{code}</span>
      <span className="flex min-w-0 max-w-full">{note}</span>
    </div>
  );
}

/** The flight path, broken: the bridge's arc leaves, and stops short over a gap. */
function BrokenPath() {
  return (
    <div aria-hidden className="relative flex min-w-12 flex-1 items-center self-center pt-3">
      <span className="h-px w-[42%] border-t-2 border-dashed border-border" />
      <span className="mx-auto grid size-6 place-items-center rounded-full bg-destructive/12 text-destructive ring-1 ring-destructive/30">
        <X className="size-3.5" />
      </span>
      <span className="h-px w-[42%] border-t-2 border-dotted border-border/60" />
      <svg viewBox="0 0 56 22" className="absolute left-[18%] top-1/2 hidden w-10 -translate-y-[70%] text-live sm:block">
        <path d="M2 19C10 8 22 4 30 6" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
      </svg>
    </div>
  );
}

const DELAY = ["delay-300", "delay-500", "delay-700"] as const;

function Leg({ i, title, done, idle }: { i: number; title: string; done?: boolean; idle?: boolean }) {
  return (
    <li className={cn("flex items-center gap-3 animate-in fade-in-0 slide-in-from-bottom-1 duration-500 fill-mode-backwards", DELAY[i])}>
      <span
        aria-hidden
        className={cn(
          "grid size-6 shrink-0 place-items-center rounded-full",
          done && "bg-foreground text-background",
          !done && !idle && "bg-destructive/12 text-destructive ring-1 ring-destructive/30",
          idle && "ring-1 ring-inset ring-border",
        )}
      >
        {done ? <Check className="size-3.5" /> : idle ? null : <X className="size-3.5" />}
      </span>
      <span className={cn("text-sm font-semibold", idle && "font-normal text-muted-foreground")}>{title}</span>
    </li>
  );
}
