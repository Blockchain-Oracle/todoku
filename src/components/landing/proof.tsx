"use client";

import NumberFlow from "@number-flow/react";
import { CheckCircle2 } from "lucide-react";
import Link from "next/link";

import { DotPattern } from "@/components/ui/dot-pattern";
import { formatDuration } from "@/lib/format";
import { cn } from "@/lib/utils";

/**
 * [02] The record is public: the scorecard's own numbers (NumberFlow, from 21st.dev shadcnspace/number-ticker-02,
 * rolls them when they change), the naira delivered inside a banknote ring (Merito), on a halftone field (Tipline,
 * Magic UI Dot Pattern). Real values at rest, so a screenshot or a slow phone never shows a zero. Nothing here is
 * typed in by hand.
 */

export interface ProofNumbers {
  windowDays: number;
  paid: number;
  deliveredRate: number | null;
  volumeLocal: number;
  deliverP50: number | null;
  refundP50: number | null;
  matches: boolean;
  referenceRefundHours: number;
}

/** The banknote ring: a guilloche of rotated ellipses, as on a note's security border. */
function Guilloche({ className }: { className?: string }) {
  const turns = Array.from({ length: 18 }, (_, i) => i * 10);
  return (
    <svg viewBox="0 0 400 400" aria-hidden className={cn("absolute inset-0 size-full", className)}>
      <defs>
        <ellipse id="g-outer" cx="200" cy="200" rx="186" ry="118" fill="none" stroke="currentColor" strokeWidth="0.7" />
        <ellipse id="g-inner" cx="200" cy="200" rx="150" ry="96" fill="none" stroke="currentColor" strokeWidth="0.6" />
      </defs>
      <g opacity="0.55">
        {turns.map((deg) => (
          <use key={`o${deg}`} href="#g-outer" transform={`rotate(${deg} 200 200)`} />
        ))}
      </g>
      <g opacity="0.35">
        {turns.map((deg) => (
          <use key={`i${deg}`} href="#g-inner" transform={`rotate(${deg + 5} 200 200)`} />
        ))}
      </g>
      <circle cx="200" cy="200" r="124" className="fill-background" />
      <circle cx="200" cy="200" r="196" fill="none" stroke="currentColor" strokeWidth="5" strokeDasharray="0.8 5" opacity="0.6" />
    </svg>
  );
}

function Stat({ label, children, note }: { label: string; children: React.ReactNode; note?: string }) {
  return (
    <div className="flex flex-col justify-between gap-5 rounded-3xl border border-border bg-card p-4 sm:gap-6 sm:p-5">
      <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-muted-foreground">{label}</p>
      <div>
        <p className="amount font-display text-[2rem] font-semibold leading-none tracking-[-0.045em] sm:text-[2.6rem]">{children}</p>
        {note ? <p className="mt-2 text-xs text-muted-foreground sm:text-sm">{note}</p> : null}
      </div>
    </div>
  );
}

export function Proof({ n }: { n: ProofNumbers }) {
  const pct = n.deliveredRate === null ? null : Math.round(n.deliveredRate * 1000) / 10;

  return (
    <div className="grid gap-4 lg:grid-cols-[1.1fr_1fr]">
      <div className="relative overflow-hidden rounded-[32px] bg-secondary p-6 sm:p-8">
        <DotPattern width={14} height={14} cr={1.1} className="fill-foreground/[0.13] [mask-image:radial-gradient(70%_70%_at_50%_50%,black,transparent)]" />
        <div className="relative mx-auto aspect-square w-full max-w-[24rem] text-live">
          <Guilloche />
          <div className="absolute inset-0 grid place-items-center text-center text-foreground">
            <div>
              <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-muted-foreground">Delivered · {n.windowDays} days</p>
              <p className="amount font-display text-[2.4rem] font-semibold leading-none tracking-[-0.05em] sm:text-5xl">
                <NumberFlow
                  value={n.volumeLocal}
                  format={{ style: "currency", currency: "NGN", currencyDisplay: "narrowSymbol", maximumFractionDigits: 0 }}
                  locales="en-NG"
                />
              </p>
              <p className="mt-2 text-sm text-muted-foreground">
                of airtime, data, power and TV
              </p>
            </div>
          </div>
        </div>
        <p className="relative mt-4 flex items-center justify-center gap-1.5 text-center text-sm text-muted-foreground">
          {n.matches ? <CheckCircle2 className="size-4 text-success-ink" /> : null}
          {n.matches ? "Every release and refund matches the escrow's own events on QIE." : "Checked against the escrow's events on QIE every minute."}
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:gap-4">
        <Stat label="Arrived" note={`${n.paid} paid bills in ${n.windowDays} days`}>
          {pct === null ? "—" : <NumberFlow value={pct} suffix="%" format={{ maximumFractionDigits: 1 }} />}
        </Stat>
        <Stat label="Time to arrive" note="Median, from payment to delivery">
          {formatDuration(n.deliverP50)}
        </Stat>
        <Stat label="Money back in" note={`Median refund. AbaPay on Celo: ${n.referenceRefundHours} h`}>
          {formatDuration(n.refundP50)}
        </Stat>
        <Link
          href="/scorecard"
          className="group flex flex-col justify-between gap-5 rounded-3xl bg-primary p-4 text-primary-foreground sm:gap-6 sm:p-5 transition-transform hover:-translate-y-0.5"
        >
          <p className="font-mono text-[11px] uppercase tracking-[0.08em] opacity-70">Every number, per biller</p>
          <p className="font-display text-xl font-semibold leading-tight tracking-[-0.03em] sm:text-2xl">
            Open the scorecard <span className="inline-block transition-transform group-hover:translate-x-1">→</span>
          </p>
        </Link>
      </div>
    </div>
  );
}
