"use client";

import NumberFlow from "@number-flow/react";
import { ArrowUpDown, Check, ChevronDown, Clock, PenLine } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useEffect, useState } from "react";

import { LogoImage, TokenLogo } from "@/components/ui/token-logo";
import { EVM_SOURCE_CHAINS, findChain } from "@/engine/chains";
import { QIE_SIDE } from "@/engine/pairs";
import { cn } from "@/lib/utils";

import type { SampleQuote } from "@/server/landing";

/**
 * The hero's stage: the app's card, playing one real quote from start to finish (type, price, review, the steps, QIE
 * landed), with the seven chains it takes coins from feeding into it and the landed QIE on its right. It loops; with
 * reduced motion it holds the priced card still.
 */

type Phase = "typing" | "priced" | "review" | "steps" | "landed";
const TIMELINE: { phase: Phase; ms: number }[] = [
  { phase: "typing", ms: 1_200 },
  { phase: "priced", ms: 2_400 },
  { phase: "review", ms: 700 },
  { phase: "steps", ms: 3_800 },
  { phase: "landed", ms: 3_000 },
];
const STEP_MS = 900;

function fmt(n: number, max = 2) {
  return n.toLocaleString("en-US", { maximumFractionDigits: max });
}

function useTimeline(still: boolean) {
  const [i, setI] = useState(still ? 1 : 0);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (still) return;
    const id = setTimeout(() => setI((n) => (n + 1) % TIMELINE.length), TIMELINE[i].ms);
    return () => clearTimeout(id);
  }, [i, still]);
  // Within "steps", one step completes every STEP_MS.
  useEffect(() => {
    if (TIMELINE[i].phase !== "steps") return;
    const id = setInterval(() => setTick((t) => t + 1), STEP_MS);
    return () => {
      clearInterval(id);
      setTick(0);
    };
  }, [i]);
  return { phase: TIMELINE[i].phase, stepsDone: TIMELINE[i].phase === "landed" ? 4 : TIMELINE[i].phase === "steps" ? Math.min(4, tick + 1) : 0 };
}

function Panel({ label, children, foot }: { label: string; children: React.ReactNode; foot?: React.ReactNode }) {
  return (
    <div className="rounded-[1.4rem] bg-secondary/70 p-3.5">
      <span className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">{label}</span>
      <div className="mt-1.5 flex items-center gap-3">{children}</div>
      {foot ? <div className="mt-1 flex min-h-5 items-center justify-between text-xs text-muted-foreground">{foot}</div> : null}
    </div>
  );
}

function TokenPill({ logo, symbol, chainId, wrapped }: { logo?: string; symbol: string; chainId: number; wrapped?: boolean }) {
  return (
    <span className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full bg-card py-1 pl-1 pr-2.5 text-[0.9375rem] font-semibold ring-1 ring-border">
      <TokenLogo logo={logo} symbol={symbol} chain={findChain(chainId)} size={28} wrapped={wrapped} />
      {symbol}
      <ChevronDown aria-hidden className="size-3.5 text-muted-foreground" />
    </span>
  );
}

function PricedCard({ sample, phase }: { sample: SampleQuote; phase: Phase }) {
  const typed = phase === "typing" ? "2" : String(sample.amountIn);
  const priced = phase !== "typing";
  return (
    <div className="flex flex-col gap-1.5">
      <Panel label="You send" foot={<><span className="font-mono">${typed}</span><span>on Base</span></>}>
        <span className="min-w-0 flex-1 font-display text-[2.2rem] font-semibold leading-none tracking-[-0.04em]">
          {typed}
          {phase === "typing" ? <span aria-hidden className="ml-0.5 inline-block h-8 w-0.5 translate-y-1 animate-pulse bg-foreground" /> : null}
        </span>
        <TokenPill logo={sample.from.logo} symbol="USDC" chainId={8453} />
      </Panel>
      <div className="relative z-10 -my-4 flex justify-center">
        <span className="flex size-9 items-center justify-center rounded-xl border-4 border-card bg-secondary">
          <ArrowUpDown aria-hidden className="size-4" />
        </span>
      </div>
      <Panel label="You get" foot={<><span className="font-mono">{priced && sample.usdOut ? `$${fmt(sample.usdOut)}` : ""}</span><span>on QIE · pays gas there</span></>}>
        <span className={cn("min-w-0 flex-1 font-display text-[2.2rem] font-semibold leading-none tracking-[-0.04em]", !priced && "text-muted-foreground/50")}>
          <NumberFlow value={priced ? sample.qieOut : 0} format={{ maximumFractionDigits: 2 }} locales="en-US" />
        </span>
        <TokenPill logo="/tokens/qie.webp" symbol="QIE" chainId={1990} />
      </Panel>
      <div className={cn("flex items-center gap-3 rounded-[1.2rem] px-3 py-2.5 ring-1 transition-all duration-500", priced ? "opacity-100 ring-foreground/80" : "opacity-0 ring-transparent")}>
        <span className="flex -space-x-1.5">
          <LogoImage src="/providers/relay.webp" symbol="Relay" size={22} className="ring-2 ring-card" />
          <LogoImage src="/providers/qie-bridge.webp" symbol="QIE Bridge" size={22} className="ring-2 ring-card" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold tabular-nums">{fmt(sample.qieOut)} QIE</span>
          <span className="block truncate text-[11px] text-muted-foreground">Relay → QIE Bridge</span>
        </span>
        <span className="flex shrink-0 items-center gap-1.5 text-[11px] text-muted-foreground">
          <span className="inline-flex items-center gap-1 rounded-full bg-secondary px-2 py-0.5">
            <Clock aria-hidden className="size-3" /> ~{Math.max(1, Math.round(sample.etaSeconds / 60))} min
          </span>
          <span className="inline-flex items-center gap-1 rounded-full bg-secondary px-2 py-0.5">
            <PenLine aria-hidden className="size-3" /> {sample.signatures}
          </span>
        </span>
      </div>
      <span
        className={cn(
          "mt-0.5 flex h-12 items-center justify-center rounded-[1.2rem] bg-primary text-[0.9375rem] font-semibold text-primary-foreground transition-transform duration-200",
          phase === "review" && "scale-[0.97]",
        )}
      >
        {priced ? "Review" : "Enter an amount"}
      </span>
    </div>
  );
}

function StepsCard({ sample, done, landed }: { sample: SampleQuote; done: number; landed: boolean }) {
  const steps = [
    { label: `Send ${sample.amountIn} USDC on Base`, you: true, chain: 8453 },
    { label: `Relay moves it to ${findChain(sample.viaChainId)?.name ?? "BNB Chain"}`, you: false, chain: sample.viaChainId },
    { label: `Release ${fmt(sample.qieOut, 1)} QIE`, you: true, chain: sample.viaChainId },
    { label: "Native QIE lands on QIE", you: false, chain: 1990 },
  ];
  return (
    <div className="flex flex-col gap-3 p-2">
      <div className="flex items-center justify-between">
        <span className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">USDC (Base) → QIE</span>
        <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-semibold", landed ? "bg-mint text-success-ink" : "bg-butter")}>{landed ? "Landed" : "In progress"}</span>
      </div>
      <ol className="flex flex-col">
        {steps.map((s, i) => {
          const isDone = i < done;
          const live = i === done && !landed;
          return (
            <li key={s.label} className="relative flex items-center gap-3 pb-3 last:pb-0">
              {i < steps.length - 1 ? <span aria-hidden className={cn("absolute left-[15px] top-8 h-[calc(100%-2rem)] w-0.5 rounded-full", isDone ? "bg-success-ink/40" : "bg-border")} /> : null}
              <span
                className={cn(
                  "relative grid size-8 shrink-0 place-items-center rounded-full transition-colors duration-300",
                  isDone ? "bg-mint text-success-ink" : live ? "bg-card ring-2 ring-live" : "bg-secondary text-muted-foreground",
                )}
              >
                {isDone ? <Check aria-hidden className="size-4" /> : <LogoImage src={findChain(s.chain)?.logo} symbol="" size={18} />}
                {live ? <span aria-hidden className="absolute inset-0 animate-ping rounded-full ring-2 ring-live/50" /> : null}
              </span>
              <span className="flex min-w-0 flex-1 items-center gap-2">
                <span className={cn("truncate text-sm font-medium", !isDone && !live && "text-muted-foreground")}>{s.label}</span>
                {s.you && !isDone ? <span className="shrink-0 rounded-full bg-secondary px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-wider text-muted-foreground">you sign</span> : null}
              </span>
            </li>
          );
        })}
      </ol>
      <div className={cn("flex items-center gap-3 rounded-[1.2rem] p-3 transition-colors duration-500", landed ? "bg-mint" : "bg-secondary/70")}>
        <LogoImage src="/tokens/qie.webp" symbol="QIE" size={34} />
        <span className="min-w-0 flex-1">
          <span className="block font-display text-xl font-semibold tabular-nums tracking-[-0.03em]">
            <NumberFlow value={landed ? sample.qieOut : 0} format={{ maximumFractionDigits: 2 }} locales="en-US" /> QIE
          </span>
          <span className="block text-xs text-muted-foreground">{landed ? "In your wallet on QIE" : "On its way"}</span>
        </span>
      </div>
    </div>
  );
}

/** Lanes from each chain into the card (desktop): SVG on the same grid as the logos, under the card's edge. */
function Lanes({ active }: { active: boolean }) {
  const ys = EVM_SOURCE_CHAINS.map((_, i) => 70 + i * 70);
  return (
    <svg viewBox="0 0 1000 560" className="absolute inset-0 size-full" aria-hidden>
      {ys.map((y, i) => (
        <g key={i}>
          <path id={`hero-lane-${i}`} d={`M80 ${y}C230 ${y} 290 280 440 280`} fill="none" stroke="var(--live)" strokeOpacity={i === 2 && active ? 0.85 : 0.22} strokeWidth={i === 2 && active ? 2.5 : 1.5} />
          <circle r="4" fill="var(--live)" opacity="0">
            <set attributeName="opacity" to={i === 2 ? "1" : ".55"} begin={`${i * 0.45}s`} />
            <animateMotion dur={`${2.6 + (i % 3) * 0.4}s`} begin={`${i * 0.45}s`} repeatCount="indefinite">
              <mpath href={`#hero-lane-${i}`} />
            </animateMotion>
          </circle>
        </g>
      ))}
      <path id="hero-out" d="M560 280C640 280 680 280 760 280" fill="none" stroke="var(--live)" strokeOpacity=".5" strokeWidth="2" strokeDasharray="3 7" strokeLinecap="round" />
    </svg>
  );
}

export function HeroStage({ sample }: { sample: SampleQuote }) {
  const reduced = useReducedMotion() ?? false;
  const { phase, stepsDone } = useTimeline(reduced);
  const tracking = phase === "steps" || phase === "landed";
  return (
    <div className="relative mx-auto w-full max-w-5xl md:aspect-[1000/560]">
      {/* Desktop: the chains on the left, lanes into the card, the landed QIE on the right. */}
      <div className="absolute inset-0 hidden md:block">
        <Lanes active={phase !== "typing"} />
        {EVM_SOURCE_CHAINS.map((c, i) => (
          <span
            key={c.id}
            title={c.name}
            className={cn(
              "absolute flex -translate-x-1/2 -translate-y-1/2 items-center gap-2 rounded-full bg-card py-1 pl-1 pr-3 text-xs font-medium shadow-[0_8px_20px_-14px_rgba(22,22,23,0.5)] ring-1 ring-border transition-opacity",
              c.id !== 8453 && "opacity-80",
            )}
            style={{ left: "8%", top: `${((70 + i * 70) / 560) * 100}%` }}
          >
            <LogoImage src={c.logo} symbol={c.name} size={24} />
            {c.name}
          </span>
        ))}
        <div
          className={cn(
            "absolute w-[13.5rem] -translate-y-1/2 rounded-[1.6rem] bg-card p-4 shadow-[0_24px_48px_-28px_rgba(22,22,23,0.45)] ring-1 transition-all duration-500",
            phase === "landed" ? "ring-success-ink/40" : "ring-border",
          )}
          style={{ left: "77%", top: "50%" }}
        >
          <span className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">Lands as you pick</span>
          <span className="mt-2 flex items-center gap-2.5">
            <LogoImage src="/tokens/qie.webp" symbol="QIE" size={40} />
            <span>
              <span className="block font-display text-2xl font-bold leading-none tracking-[-0.03em]">QIE</span>
              <span className="mt-1 block text-xs text-muted-foreground">Native, pays its own gas</span>
            </span>
          </span>
          <span className="mt-3 flex items-center gap-1.5">
            <span className="flex -space-x-1.5">
              {QIE_SIDE.slice(1, 5).map((t) => (
                <span key={t.symbol} title={t.symbol} className="rounded-full ring-2 ring-card">
                  <TokenLogo logo={t.logo} symbol={t.symbol} size={20} wrapped={t.wrapped} />
                </span>
              ))}
            </span>
            <span className="text-[11px] text-muted-foreground">or WQIE, QUSDC and more</span>
          </span>
          <span className={cn("mt-3 flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold transition-colors", phase === "landed" ? "bg-mint text-success-ink" : "bg-secondary text-muted-foreground")}>
            <Check aria-hidden className="size-3.5" /> In your own wallet
          </span>
        </div>
      </div>

      {/* The card: centre stage on every width. */}
      <div className="relative z-10 mx-auto w-full max-w-[24rem] md:absolute md:left-1/2 md:top-1/2 md:-translate-x-1/2 md:-translate-y-1/2">
        <div aria-hidden className="absolute -inset-10 -z-10 rounded-full bg-[radial-gradient(closest-side,rgb(255_90_31/0.28),transparent)] blur-2xl" />
        <div className="rounded-[2rem] border border-border bg-card p-2 shadow-[0_40px_80px_-40px_rgba(22,22,23,0.45)]">
          <div className="flex items-center justify-between px-2.5 pb-1.5 pt-1">
            <span className="text-[0.9375rem] font-medium">{tracking ? "Your transfer" : "Bridge"}</span>
            <span className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
              <span aria-hidden className="size-1.5 rounded-full bg-success-ink" /> Live quote
            </span>
          </div>
          <AnimatePresence mode="wait" initial={false}>
            <motion.div key={tracking ? "steps" : "card"} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.25 }}>
              {tracking ? <StepsCard sample={sample} done={stepsDone} landed={phase === "landed"} /> : <PricedCard sample={sample} phase={phase} />}
            </motion.div>
          </AnimatePresence>
        </div>
        {/* Phone: the chains it takes coins from, and where they land. */}
        <div className="mt-5 flex items-center justify-center gap-3 md:hidden">
          <span className="flex -space-x-2">
            {EVM_SOURCE_CHAINS.map((c) => (
              <span key={c.id} className="rounded-full ring-2 ring-background">
                <LogoImage src={c.logo} symbol={c.name} size={26} />
              </span>
            ))}
          </span>
          <ArrowUpDown aria-hidden className="size-4 -rotate-90 text-[var(--live)]" />
          <LogoImage src="/tokens/qie.webp" symbol="QIE" size={30} />
        </div>
      </div>
    </div>
  );
}
