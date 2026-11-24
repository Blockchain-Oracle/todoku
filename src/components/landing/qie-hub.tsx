"use client";

/* eslint-disable @next/next/no-img-element -- local logos */
import { LineChart, ScanSearch, ShieldCheck } from "lucide-react";
import { type ReactNode, type RefObject, useRef, useState } from "react";

import { AnimatedBeam } from "@/components/ui/animated-beam";

/**
 * Built on QIE as a hub diagram (tasteskill diagram card: a hub with branches, pulses running along the lines): the
 * escrow on QIE mainnet in the middle, and each QIE part Todoku uses around it, with its real mark where it has one.
 * The pulses run twice when it is drawn and again when you point at it. Phones get the same parts as a list.
 */

interface Part {
  name: string;
  role: string;
  mark: ReactNode;
}

const logo = (src: string) => <img src={src} alt="" width={40} height={40} loading="lazy" decoding="async" className="size-10 rounded-full bg-white object-contain p-0.5" />;
const icon = (Icon: typeof LineChart) => (
  <span className="grid size-10 place-items-center rounded-full bg-muted">
    <Icon className="size-5" />
  </span>
);

const LEFT: Part[] = [
  { name: "QIE Wallet", role: "Opens Todoku and pays with one signature", mark: logo("/logos/qie-wallet.png") },
  { name: "QIEDEX", role: "Swaps QIE into the exact QUSDC, inside the payment", mark: logo("/logos/qiedex.png") },
  { name: "QUSDC", role: "Every bill is held and refunded in it", mark: logo("/logos/qusdc.png") },
];

const RIGHT: Part[] = [
  { name: "QIE ID", role: "Names on receipts, the cashback tier, who runs a shop", mark: logo("/logos/qie-id.png") },
  { name: "Naira feed", role: "The rate Todoku prices with, published on QIE", mark: icon(LineChart) },
  { name: "QIE explorer", role: "Every receipt links to its transaction", mark: icon(ScanSearch) },
];

function Node({ part, nodeRef }: { part: Part; nodeRef?: RefObject<HTMLDivElement | null> }) {
  return (
    <div ref={nodeRef} className="relative z-10 flex min-w-0 flex-col items-start gap-2 rounded-2xl border border-border bg-card p-3 sm:flex-row sm:items-center sm:gap-3 sm:pr-4">
      {part.mark}
      <div className="min-w-0">
        <h3 translate="no" className="font-semibold">
          {part.name}
        </h3>
        <p className="text-[13px] leading-snug text-muted-foreground">{part.role}</p>
      </div>
    </div>
  );
}

export function QieHub() {
  const box = useRef<HTMLDivElement>(null);
  const hub = useRef<HTMLDivElement>(null);
  const left = [useRef<HTMLDivElement>(null), useRef<HTMLDivElement>(null), useRef<HTMLDivElement>(null)];
  const right = [useRef<HTMLDivElement>(null), useRef<HTMLDivElement>(null), useRef<HTMLDivElement>(null)];
  const [play, setPlay] = useState(0);

  return (
    <div
      ref={box}
      data-diagram
      data-ui
      onPointerEnter={() => setPlay((n) => n + 1)}
      className="relative mt-10 grid flex-1 grid-cols-2 grid-rows-[auto_1fr] gap-3 rounded-[28px] border border-border bg-card/60 p-3 sm:grid-cols-1 sm:grid-rows-none sm:content-start sm:p-6 lg:mt-12 lg:min-h-0 lg:flex-[1_1_0] lg:grid-cols-[minmax(0,1fr)_16rem_minmax(0,1fr)] lg:content-center lg:gap-10 lg:p-10"
    >
      <div className="grid content-around gap-3 sm:grid-cols-3 sm:content-between lg:grid-cols-1 lg:gap-8">
        {LEFT.map((part, i) => (
          <Node key={part.name} part={part} nodeRef={left[i]} />
        ))}
      </div>

      <div className="order-first col-span-2 grid place-items-center sm:col-span-1 lg:order-none">
        <div
          ref={hub}
          className="relative z-10 flex w-full flex-col items-center gap-3 rounded-[28px] bg-primary p-6 text-center text-primary-foreground shadow-[0_24px_60px_-28px_rgb(22_22_23/0.7)]"
        >
          <span className="grid size-14 shrink-0 place-items-center rounded-full bg-primary-foreground text-primary sm:size-16">
            <ShieldCheck className="size-7 sm:size-8" />
          </span>
          <div>
            <h3 className="text-xl font-semibold tracking-[-0.02em]">The Todoku escrow</h3>
            <p className="mt-1 text-[13px] opacity-75">
              A contract for <span translate="no">QIE</span> mainnet, chain 1990
            </p>
          </div>
        </div>
      </div>

      <div className="grid content-around gap-3 sm:grid-cols-3 sm:content-between lg:grid-cols-1 lg:gap-8">
        {RIGHT.map((part, i) => (
          <Node key={part.name} part={part} nodeRef={right[i]} />
        ))}
      </div>

      {/* The branches: desktop only, where the parts sit around the hub. */}
      <div aria-hidden className="pointer-events-none absolute inset-0 hidden text-foreground lg:block">
        {[...left, ...right].map((ref, i) => (
          <AnimatedBeam
            key={i}
            containerRef={box}
            fromRef={hub}
            toRef={ref}
            reverse={i < 3}
            duration={2.6}
            delay={i * 0.18}
            rounds={2}
            playKey={play}
            pathColor="currentColor"
            pathWidth={2}
            pathOpacity={0.14}
            gradientStartColor="#ff5a1f"
            gradientStopColor="#ffb08a"
          />
        ))}
      </div>
    </div>
  );
}
