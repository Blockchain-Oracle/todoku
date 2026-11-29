import { ArrowRight } from "lucide-react";
import Link from "next/link";

import { EVM_SOURCE_CHAINS } from "@/engine/chains";
import { QIE_SIDE } from "@/engine/pairs";
import type { LandingData } from "@/server/landing";

import { HeroStage } from "./hero-stage";

function seconds(s: number | null) {
  if (s === null) return null;
  return s < 120 ? `${s} s` : `${Math.round(s / 60)} min`;
}

/**
 * The hero: the line from lines.md in two tones, one sentence, Open app; then the stage (the app's card playing a live
 * quote, fed by seven chains, landing as QIE), the live "Right now" line and four facts.
 */
export function Hero({ data }: { data: LandingData }) {
  const { sample, totals } = data;
  const release = seconds(totals.releaseMedian);
  const facts = [
    { value: String(EVM_SOURCE_CHAINS.length), label: "chains in" },
    { value: "$0", label: "Todoku fee" },
    { value: String(QIE_SIDE.length), label: "QIE tokens out" },
    { value: release ?? "No sign-in", label: release ? "median release" : "connect and go" },
  ];
  return (
    <section className="relative isolate overflow-hidden pb-16 pt-14 sm:pt-20">
      {/* Paper with a dot grid, warmed by one glow behind the card. */}
      <div
        aria-hidden
        className="absolute inset-0 -z-10 bg-[radial-gradient(var(--border)_1.2px,transparent_1.2px)] [background-size:22px_22px] [mask-image:radial-gradient(ellipse_at_50%_40%,black_30%,transparent_75%)]"
      />
      <div aria-hidden className="absolute left-1/2 top-[38rem] -z-10 h-[34rem] w-[min(70rem,140%)] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[radial-gradient(closest-side,rgb(255_90_31/0.22),rgb(255_140_60/0.08)_60%,transparent)] blur-3xl" />

      <div className="wrap flex flex-col items-center gap-6 text-center">
        <span className="flex items-center gap-2 rounded-full bg-card/85 py-1.5 pl-2 pr-3.5 font-mono text-[11px] uppercase tracking-[0.08em] text-foreground/80 ring-1 ring-border">
          <span className="relative flex size-2">
            <span className="absolute inset-0 animate-ping rounded-full bg-success-ink opacity-50 motion-reduce:hidden" />
            <span className="relative size-2 rounded-full bg-success-ink" />
          </span>
          Live on QIE mainnet<span className="max-sm:hidden"> · Relay · QIE Bridge</span>
        </span>
        <h1 className="font-display text-[3.1rem] font-bold leading-[0.92] tracking-[-0.05em] sm:text-[5.25rem] lg:text-[6.25rem]">
          Bridge to QIE,
          <br />
          <span className="text-second">and back.</span>
        </h1>
        <p className="max-w-[36rem] text-balance text-[1.0625rem] leading-relaxed text-muted-foreground sm:text-lg">
          Bring any coin from ten chains into QIE as the token you choose, from Ethereum and Base to Solana, Tron and TON, and take it back out. No sign-in, no fee from us.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3">
          <Link
            href="/app"
            className="group inline-flex h-14 items-center gap-2 rounded-full bg-primary px-8 text-[1.0625rem] font-semibold text-primary-foreground transition-transform active:scale-[0.97]"
          >
            Open app
            <ArrowRight aria-hidden className="size-5 transition-transform group-hover:translate-x-0.5" />
          </Link>
          <a href="#how" className="inline-flex h-14 items-center rounded-full bg-card px-7 font-semibold ring-1 ring-border transition-colors hover:bg-secondary">
            How it works
          </a>
        </div>
      </div>

      <div className="wrap mt-12 sm:mt-14">
        {sample ? <HeroStage sample={sample} /> : null}
      </div>

      <div className="wrap mt-8 flex flex-col items-center gap-8">
        {sample ? (
          <Link href="/app" className="group inline-flex items-center gap-2 text-center font-mono text-xs text-muted-foreground transition-colors hover:text-foreground">
            <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-success-ink" />
            Right now: {sample.amountIn} USDC on Base → {sample.qieOut.toLocaleString("en-US", { maximumFractionDigits: 2 })} QIE, via Relay and QIE Bridge
            <ArrowRight aria-hidden className="size-3.5 transition-transform group-hover:translate-x-0.5" />
          </Link>
        ) : null}
        <dl className="grid w-full max-w-3xl grid-cols-2 overflow-hidden rounded-3xl bg-card ring-1 ring-border sm:grid-cols-4">
          {facts.map((f, i) => (
            <div key={f.label} className={`flex flex-col items-center gap-1 px-4 py-5 text-center ${i % 2 ? "border-l border-border" : ""} ${i >= 2 ? "border-t border-border sm:border-t-0" : ""} ${i === 2 ? "sm:border-l" : ""}`}>
              <dd className="font-display text-[1.9rem] font-bold leading-none tracking-[-0.04em]">{f.value}</dd>
              <dt className="text-sm text-muted-foreground">{f.label}</dt>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
