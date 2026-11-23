"use client";

/* eslint-disable @next/next/no-img-element -- local logos */
import { ArrowLeft, ArrowUpRight, Check, Loader2, RotateCcw, ShieldCheck, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useEffect, useState } from "react";

import { IPhoneMockup } from "@/components/ui/iphone-mockup";
import { DotPattern } from "@/components/ui/dot-pattern";
import { formatDuration, formatNaira } from "@/lib/format";
import { cn } from "@/lib/utils";

/**
 * The hero's product shot (AppDebut's phone with the real app inside, Stash's glow, Tipline's halftone): one bill
 * paid end to end in Todoku's own screens, twice. First it arrives; then the same payment fails and comes back, so
 * the motto plays out on the phone. The escrow card beside it follows each step. The example bill (₦1,000 of MTN
 * airtime) is an illustration; the times and the record come from the scorecard, and QIE's price from QIEDEX.
 */

export interface HeroNumbers {
  /** Median seconds from payment to delivery, and to a refund (scorecard, last 30 days). */
  deliverSeconds: number | null;
  refundSeconds: number | null;
  deliveredRate: number | null;
  /** QIE per naira at today's rate, for the "≈ QIE" line. */
  qiePerNaira: number | null;
}

const AMOUNT = 1_000;
const TO = "•••• 4567";

type Phase = "pay" | "held" | "delivered" | "failed" | "refunded";
type Ending = "arrives" | "back";

const SCRIPT: Record<Ending, { phase: Phase; ms: number }[]> = {
  arrives: [
    { phase: "pay", ms: 2600 },
    { phase: "held", ms: 2200 },
    { phase: "delivered", ms: 3600 },
  ],
  back: [
    { phase: "pay", ms: 2600 },
    { phase: "held", ms: 1900 },
    { phase: "failed", ms: 1500 },
    { phase: "refunded", ms: 3600 },
  ],
};

function useScript() {
  const [ending, setEnding] = useState<Ending>("arrives");
  const [step, setStep] = useState(0);
  const [still, setStill] = useState(false);

  useEffect(() => {
    const reduce = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)");
    if (!reduce?.matches) return;
    // No motion: show where each ending lands and let the switch flip between them.
    const id = setTimeout(() => {
      setStill(true);
      setStep(SCRIPT.arrives.length - 1);
    }, 0);
    return () => clearTimeout(id);
  }, []);

  useEffect(() => {
    if (still) return;
    const id = setTimeout(() => {
      if (step < SCRIPT[ending].length - 1) setStep(step + 1);
      else {
        setEnding(ending === "arrives" ? "back" : "arrives");
        setStep(0);
      }
    }, SCRIPT[ending][step].ms);
    return () => clearTimeout(id);
  }, [ending, step, still]);

  const pick = (next: Ending) => {
    setEnding(next);
    setStep(still ? SCRIPT[next].length - 1 : 0);
  };
  return { ending, phase: SCRIPT[ending][step].phase, pick };
}

export function HeroDemo({ numbers }: { numbers: HeroNumbers }) {
  const { ending, phase, pick } = useScript();

  return (
    <div className="relative mx-auto w-full max-w-[34rem]">
      {/* Glow and halftone behind the phone. */}
      <div aria-hidden className="absolute left-1/2 top-[52%] size-[30rem] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[radial-gradient(closest-side,var(--color-live),transparent)] opacity-[0.16] blur-2xl sm:size-[38rem]" />
      <div aria-hidden className="absolute left-1/2 top-[52%] size-[24rem] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[radial-gradient(closest-side,var(--color-butter),transparent)] sm:size-[30rem]" />
      <DotPattern
        width={11}
        height={11}
        cr={1.1}
        className="fill-foreground/[0.2] [mask-image:radial-gradient(46%_48%_at_50%_52%,black,transparent)]"
      />

      <div className="relative flex flex-col items-center gap-5">
        <EndingSwitch ending={ending} onPick={pick} />

        <div className="relative">
          <Phone phase={phase} numbers={numbers} />
          <RecordCard numbers={numbers} className="absolute -right-8 top-[3%] hidden sm:block lg:-right-6 xl:-right-24 2xl:-right-32" />
          <EscrowCard phase={phase} className="absolute -left-10 top-[63%] hidden sm:block lg:-left-14 xl:-left-24" />
        </div>
        <EscrowCard phase={phase} className="-mt-16 w-[min(19rem,90%)] sm:hidden" />
      </div>
    </div>
  );
}

/** "Arrives / or comes back": which ending is playing, and a way to watch the other one. */
function EndingSwitch({ ending, onPick }: { ending: Ending; onPick: (e: Ending) => void }) {
  const items: { key: Ending; label: string; dot: string }[] = [
    { key: "arrives", label: "Arrives", dot: "bg-success-ink" },
    { key: "back", label: "or comes back", dot: "bg-refund" },
  ];
  return (
    <div role="tablist" aria-label="Watch an ending" className="relative z-10 flex items-center gap-1 rounded-full border border-border bg-card p-1 shadow-[0_8px_24px_-16px_rgb(22_22_23/0.4)]">
      {items.map((item) => {
        const active = ending === item.key;
        return (
          <button
            key={item.key}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onPick(item.key)}
            className={cn(
              "relative flex items-center gap-2 rounded-full px-3.5 py-1.5 text-sm font-semibold transition-colors",
              active ? "text-primary-foreground" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {active ? (
              <motion.span layoutId="ending-pill" className="absolute inset-0 rounded-full bg-primary" transition={{ type: "spring", bounce: 0.18, duration: 0.45 }} />
            ) : null}
            <span className={cn("relative size-2 rounded-full", item.dot)} />
            <span className="relative">{item.label}</span>
          </button>
        );
      })}
    </div>
  );
}

// ── The phone ────────────────────────────────────────────────────────────────────────────────

function Phone({ phase, numbers }: { phase: Phase; numbers: HeroNumbers }) {
  return (
    // The mockup is drawn at the device's own size (393 × 852 + bezel) and scaled down as one piece.
    <div className="[--s:0.62] sm:[--s:0.7] lg:[--s:0.74]" style={{ width: "calc(417px * var(--s))", height: "calc(876px * var(--s))" }}>
      <div style={{ transform: "scale(var(--s))", transformOrigin: "top left" }}>
        <IPhoneMockup
          model="15-pro"
          color="space-black"
          safeArea={false}
          showHomeIndicator={false}
          innerShadow={false}
          screenBg="var(--background)"
          shadow="0 50px 80px -30px rgb(22 22 23 / 0.45), 0 18px 36px -18px rgb(22 22 23 / 0.35)"
          // A hairline edge so the dark frame still reads on the dark theme.
          frameStyle={{ outline: "1.5px solid color-mix(in oklab, var(--foreground) 16%, transparent)", outlineOffset: "-1.5px" }}
        >
          <div className="flex h-full flex-col px-5 pb-3 pt-[18px] text-foreground" aria-hidden>
            <StatusBar />
            <div className="mt-7 flex items-center justify-between">
              <span className="grid size-10 place-items-center rounded-full border border-border bg-card">
                {phase === "pay" ? <ArrowLeft className="size-5" /> : <X className="size-5" />}
              </span>
              <span className="inline-flex items-baseline font-display text-[22px] font-bold tracking-[-0.045em]">
                todoku
                <span className="ml-0.5 inline-block size-[6px] -translate-y-[10px] rounded-full bg-live" />
              </span>
              <span className="size-10 rounded-full bg-[conic-gradient(from_200deg,#2f5da8,#5bc18a,#efe0bf,#2f5da8)]" />
            </div>

            <div className="relative mt-5 flex-1">
              <AnimatePresence mode="wait" initial={false}>
                <motion.div
                  key={phase === "failed" ? "held" : phase}
                  initial={{ opacity: 0, y: 14 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                  transition={{ duration: 0.32, ease: "easeOut" }}
                  className="absolute inset-0"
                >
                  {phase === "pay" ? (
                    <PayScreen numbers={numbers} />
                  ) : phase === "held" || phase === "failed" ? (
                    <ProgressScreen failed={phase === "failed"} />
                  ) : (
                    <DoneScreen refunded={phase === "refunded"} numbers={numbers} />
                  )}
                </motion.div>
              </AnimatePresence>
            </div>
            <div className="mx-auto mt-2 h-[5px] w-[134px] rounded-full bg-foreground/80" />
          </div>
        </IPhoneMockup>
      </div>
    </div>
  );
}

function StatusBar() {
  return (
    <div className="flex items-center justify-between px-3 text-[15px] font-semibold">
      <span>9:41</span>
      <span className="flex items-center gap-1.5">
        <span className="flex items-end gap-[2px]">
          {[5, 7, 9, 11].map((h) => (
            <span key={h} className="w-[3px] rounded-sm bg-foreground" style={{ height: h }} />
          ))}
        </span>
        <span className="h-[11px] w-[22px] rounded-[3px] border border-foreground/60 p-[1.5px]">
          <span className="block h-full w-3/4 rounded-[1px] bg-foreground" />
        </span>
      </span>
    </div>
  );
}

function Mono({ children, className }: { children: React.ReactNode; className?: string }) {
  return <p className={cn("font-mono text-[11px] uppercase tracking-[0.08em] text-muted-foreground", className)}>{children}</p>;
}

function PayScreen({ numbers }: { numbers: HeroNumbers }) {
  const qie = numbers.qiePerNaira ? AMOUNT * numbers.qiePerNaira : null;
  return (
    <div className="flex h-full flex-col">
      <p className="font-display text-[30px] font-semibold leading-none tracking-[-0.045em]">Review</p>
      <div className="mt-4 overflow-hidden rounded-[24px] border border-border bg-card">
        <div className="flex items-center gap-3 p-4">
          <img src="/logos/mtn.png" alt="" className="size-11 rounded-full" />
          <div className="flex-1">
            <p className="text-[16px] font-semibold">0803 ••• 4567</p>
            <p className="text-[14px] text-muted-foreground">MTN airtime</p>
          </div>
          <span className="flex items-center gap-1.5 rounded-full bg-background px-2.5 py-1 font-mono text-[11px] text-muted-foreground">
            <span className="size-1.5 animate-pulse rounded-full bg-live" /> Held 0:58
          </span>
        </div>
        <div className="space-y-2 border-t border-dashed border-border px-4 py-3.5 text-[14px]">
          <Line label="Airtime" value={formatNaira(AMOUNT)} />
          <Line label="Our fee" value="₦0" />
          <Line
            label="Swap"
            value={
              <span className="inline-flex items-center gap-1.5">
                <img src="/logos/qiedex.png" alt="" className="size-4 rounded-full bg-white" /> QIEDEX
              </span>
            }
          />
        </div>
        <div className="flex items-end justify-between border-t border-border bg-background/60 px-4 py-4">
          <div>
            <Mono>You pay</Mono>
            <p className="font-display text-[40px] font-semibold leading-none tracking-[-0.05em]">{formatNaira(AMOUNT)}</p>
          </div>
          {qie !== null ? (
            <p className="pb-1 text-right text-[14px] font-semibold">≈ {qie.toFixed(qie < 10 ? 2 : 1)} QIE</p>
          ) : null}
        </div>
      </div>
      <p className="mt-3 flex items-start gap-2 px-1 text-[13px] text-muted-foreground">
        <ShieldCheck className="mt-0.5 size-4 shrink-0 text-success-ink" />
        Held in the escrow on QIE until it arrives.
      </p>
      <PayButton />
    </div>
  );
}

/** The button presses itself halfway through the step, then waits on the chain. */
function PayButton() {
  const [pressed, setPressed] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setPressed(true), 1300);
    return () => clearTimeout(id);
  }, []);
  return (
    <motion.div
      animate={pressed ? { scale: [1, 0.96, 1] } : { scale: 1 }}
      transition={{ duration: 0.35 }}
      className="mt-auto mb-2 flex h-[54px] items-center justify-center gap-2 rounded-full bg-primary text-[17px] font-semibold text-primary-foreground"
    >
      {pressed ? (
        <>
          <Loader2 className="size-5 animate-spin" /> Confirming on QIE…
        </>
      ) : (
        `Pay ${formatNaira(AMOUNT)}`
      )}
    </motion.div>
  );
}

function Line({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-muted-foreground">{label}</span>
      <span className="font-medium">{value}</span>
    </div>
  );
}

function ProgressScreen({ failed }: { failed: boolean }) {
  return (
    <div className="flex h-full flex-col gap-4">
      <div className="flex flex-col items-center gap-2 rounded-[28px] border border-border bg-card px-5 py-7 text-center">
        <img src="/logos/mtn.png" alt="" className="size-14 rounded-full" />
        <p className="font-display text-[48px] font-semibold leading-none tracking-[-0.055em]">{formatNaira(AMOUNT)}</p>
        <p className="text-[14px] text-muted-foreground">MTN airtime to {TO}</p>
        <span
          className={cn(
            "mt-1 inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[14px] font-semibold",
            failed ? "bg-warning text-warning-foreground" : "bg-muted",
          )}
        >
          {failed ? null : <span className="size-2 animate-pulse rounded-full bg-live" />}
          {failed ? "Refunding" : "Delivering"}
        </span>
      </div>
      <div className="rounded-[28px] border border-border bg-card p-5">
        <Mono className="mb-4">Updates</Mono>
        <Step state="done" title="Paid" note="Held safely on QIE until it's delivered." />
        {failed ? (
          <Step state="failed" title="MTN couldn't deliver" note="The money goes back to you now." last />
        ) : (
          <Step state="active" title="Delivering to •••• 4567" note="Usually a few seconds." last />
        )}
      </div>
    </div>
  );
}

function Step({ state, title, note, last }: { state: "done" | "active" | "failed"; title: string; note: string; last?: boolean }) {
  return (
    <div className="relative flex gap-3 pb-1">
      {!last ? <span className="absolute left-[11px] top-7 h-[calc(100%-1.25rem)] w-[2px] bg-primary" /> : null}
      <span
        className={cn(
          "grid size-6 shrink-0 place-items-center rounded-full",
          state === "done" && "bg-primary text-primary-foreground",
          state === "active" && "border-2 border-border",
          state === "failed" && "bg-destructive text-white",
        )}
      >
        {state === "done" ? <Check className="size-3.5" /> : state === "failed" ? <X className="size-3.5" /> : <Loader2 className="size-3.5 animate-spin" />}
      </span>
      <div className={cn("min-w-0", !last && "pb-6")}>
        <p className="text-[15px] font-semibold">{title}</p>
        <p className="text-[13px] text-muted-foreground">{note}</p>
      </div>
    </div>
  );
}

function DoneScreen({ refunded, numbers }: { refunded: boolean; numbers: HeroNumbers }) {
  const seconds = refunded ? numbers.refundSeconds : numbers.deliverSeconds;
  return (
    <div className="flex h-full flex-col gap-4">
      <div className="rounded-[28px] border border-border bg-card p-5 shadow-[0_24px_48px_-32px_rgb(22_22_23/0.35)]">
        <div className="flex items-center justify-between">
          <motion.span
            initial={{ scale: 0.6, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ type: "spring", bounce: 0.45, duration: 0.6, delay: 0.15 }}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[15px] font-semibold",
              refunded ? "bg-refund-surface text-refund" : "bg-success text-success-foreground",
            )}
          >
            {refunded ? <RotateCcw className="size-4" /> : <Check className="size-4" />}
            {refunded ? "Refunded" : "Delivered"}
          </motion.span>
          <Mono className="text-[10px]">Todoku receipt</Mono>
        </div>
        <div className="mt-6 flex items-end justify-between">
          <div>
            <p className="font-display text-[50px] font-semibold leading-none tracking-[-0.055em]">{formatNaira(AMOUNT)}</p>
            <p className="mt-2 text-[14px] text-muted-foreground">MTN airtime to {TO}</p>
          </div>
          <img src="/logos/mtn.png" alt="" className="size-12 rounded-full" />
        </div>
        <div className="-mx-5 my-5 border-t-2 border-dashed border-border" />
        <div className="grid grid-cols-2 gap-3 text-[14px]">
          <div>
            <Mono className="text-[10px]">{refunded ? "Back in" : "Arrived in"}</Mono>
            <p className="mt-1 font-semibold">{seconds !== null ? formatDuration(seconds) : refunded ? "Seconds" : "Seconds"}</p>
          </div>
          <div className="text-right">
            <Mono className="text-[10px]">{refunded ? "Back to" : "Paid with"}</Mono>
            <p className="mt-1 font-semibold">{refunded ? "Your wallet" : "QIE"}</p>
          </div>
        </div>
        <div className="mt-5 flex justify-center">
          <span className="inline-flex items-center gap-1 rounded-full border border-border px-3 py-1.5 text-[14px] font-semibold">
            {refunded ? "Refund" : "Release"} on QIE <ArrowUpRight className="size-3.5" />
          </span>
        </div>
      </div>
      <div className={cn("flex items-center gap-3 rounded-[22px] p-3.5 text-[14px]", refunded ? "bg-sky" : "bg-mint")}>
        <span className={cn("grid size-9 place-items-center rounded-full bg-background", refunded ? "text-refund" : "text-success-ink")}>
          {refunded ? <RotateCcw className="size-4" /> : <ShieldCheck className="size-4" />}
        </span>
        <p className="font-semibold leading-snug">
          {refunded ? "The escrow sent it back on its own. Nobody had to ask." : "Released to Todoku only after it arrived."}
        </p>
      </div>
    </div>
  );
}

// ── Beside the phone ─────────────────────────────────────────────────────────────────────────

const ESCROW_LINE: Record<Phase, { text: string; dot: string }> = {
  pay: { text: "Waiting for your payment", dot: "bg-ink-foreground/40" },
  held: { text: `Holding ${formatNaira(AMOUNT)}`, dot: "bg-live animate-pulse" },
  failed: { text: `Holding ${formatNaira(AMOUNT)}`, dot: "bg-live animate-pulse" },
  delivered: { text: "Released after delivery", dot: "bg-[#5bc18a]" },
  refunded: { text: `Sent ${formatNaira(AMOUNT)} back to you`, dot: "bg-[#8fb0e6]" },
};

/** The escrow contract's side of the same payment, step by step. */
function EscrowCard({ phase, className }: { phase: Phase; className?: string }) {
  const line = ESCROW_LINE[phase];
  return (
    <div className={cn("z-10 rounded-[22px] bg-ink p-4 text-ink-foreground shadow-[0_24px_48px_-20px_rgb(22_22_23/0.55)] ring-1 ring-white/10 sm:w-[15.5rem]", className)}>
      <p className="flex items-center gap-1.5 text-sm font-semibold">
        <ShieldCheck className="size-4 text-[#5bc18a]" /> Escrow on QIE
      </p>
      <AnimatePresence mode="wait" initial={false}>
        <motion.p
          key={line.text}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.25 }}
          className="mt-2.5 flex items-center gap-2 font-display text-lg font-semibold leading-tight tracking-[-0.02em]"
        >
          <span className={cn("size-2 shrink-0 rounded-full", line.dot)} />
          {line.text}
        </motion.p>
      </AnimatePresence>
      <p className="mt-1.5 text-xs text-ink-foreground/60">Pays out only on delivery. Refunds on its own.</p>
    </div>
  );
}

/** The real record, from the scorecard: shown once there is one. */
function RecordCard({ numbers, className }: { numbers: HeroNumbers; className?: string }) {
  if (numbers.deliveredRate === null && numbers.refundSeconds === null) return null;
  return (
    <Link
      href="/scorecard"
      className={cn(
        "z-10 block w-[13rem] rounded-[20px] border border-border bg-card p-3.5 shadow-[0_24px_48px_-24px_rgb(22_22_23/0.35)] transition-transform hover:-translate-y-0.5",
        className,
      )}
    >
      <p className="font-mono text-[10.5px] uppercase tracking-[0.08em] text-muted-foreground">On the record · 30 days</p>
      <div className="mt-2 grid grid-cols-2 gap-2">
        {numbers.deliveredRate !== null ? (
          <div>
            <p className="font-display text-[1.45rem] font-semibold leading-none tracking-[-0.04em]">
              {Math.round(numbers.deliveredRate * 100)}%
            </p>
            <p className="mt-1 text-xs text-muted-foreground">arrived</p>
          </div>
        ) : null}
        {numbers.refundSeconds !== null ? (
          <div>
            <p className="font-display text-[1.45rem] font-semibold leading-none tracking-[-0.04em]">
              {formatDuration(numbers.refundSeconds)}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">to refund</p>
          </div>
        ) : null}
      </div>
      <p className="mt-2.5 flex items-center gap-1 text-xs font-semibold">
        Open the scorecard <ArrowUpRight className="size-3.5" />
      </p>
    </Link>
  );
}
