"use client";

/* eslint-disable @next/next/no-img-element -- chain and token marks */
import { ArrowUpRight } from "lucide-react";
import { useRef, useState } from "react";

import { AnimatedBeam } from "@/components/ui/animated-beam";

/**
 * No QIE yet? Many chains, one QIE (the bridge's own picture): the coins people already hold stream into one QIE
 * mark, and Todoku Bridge sends the QIE to their wallet. The beams play when the section is drawn and again on hover.
 */

const SOURCES = [
  { name: "USDC on Base", logo: "https://coin-images.coingecko.com/coins/images/6319/large/usdc.png", chain: "https://assets.relay.link/icons/8453/light.png" },
  { name: "USDT on BNB Chain", logo: "https://coin-images.coingecko.com/coins/images/325/large/Tether.png", chain: "https://assets.relay.link/icons/currencies/bnb.png" },
  { name: "ETH on Ethereum", logo: "https://assets.relay.link/icons/currencies/eth.png", chain: "https://assets.relay.link/icons/1/light.png" },
  { name: "SOL on Solana", logo: "https://assets.relay.link/icons/currencies/sol.png", chain: "https://assets.relay.link/icons/792703809/light.png" },
  { name: "TRX on Tron", logo: "https://assets.relay.link/icons/728126428/light.png", chain: "https://assets.relay.link/icons/728126428/light.png" },
  { name: "TON on TON", logo: "https://assets.relay.link/icons/currencies/ton.png", chain: "https://assets.relay.link/icons/currencies/ton.png" },
];

export function BridgeDoor({ bridgeUrl }: { bridgeUrl: string }) {
  const container = useRef<HTMLDivElement>(null);
  const target = useRef<HTMLDivElement>(null);
  const a = useRef<HTMLDivElement>(null);
  const b = useRef<HTMLDivElement>(null);
  const c = useRef<HTMLDivElement>(null);
  const d = useRef<HTMLDivElement>(null);
  const e = useRef<HTMLDivElement>(null);
  const f = useRef<HTMLDivElement>(null);
  const [play, setPlay] = useState(0);
  const beam = {
    containerRef: container,
    toRef: target,
    duration: 2.6,
    pathColor: "currentColor",
    pathWidth: 2.5,
    pathOpacity: 0.14,
    gradientStartColor: "#ff5a1f",
    gradientStopColor: "#ffb08a",
    rounds: 2,
    playKey: play,
  } as const;

  return (
    <div className="grid flex-1 items-center gap-10 lg:grid-cols-2 lg:gap-16">
      <div className="space-y-6">
        <ol className="space-y-4 text-base text-body">
          {[
            "Pick what you hold, on any of ten chains: Ethereum, Base, BNB Chain, Arbitrum, Optimism, Polygon, Avalanche, Solana, Tron or TON.",
            "Sign in your own wallet, or send from an exchange to a deposit address. The bridge swaps it on the way.",
            "QIE lands in your Todoku wallet, ready to pay a bill.",
          ].map((line, i) => (
            <li key={line} className="flex gap-3">
              <span className="grid size-7 shrink-0 place-items-center rounded-full bg-foreground font-mono text-xs font-semibold text-background">{i + 1}</span>
              {line}
            </li>
          ))}
        </ol>
        <a
          href={bridgeUrl}
          target="_blank"
          rel="noreferrer"
          className="inline-flex h-12 items-center gap-2 rounded-full bg-primary px-6 text-[15px] font-semibold text-primary-foreground transition-opacity hover:opacity-90"
        >
          Open Todoku Bridge <ArrowUpRight className="size-4" />
        </a>
      </div>

      <div
        ref={container}
        onPointerEnter={() => setPlay((n) => n + 1)}
        role="img"
        aria-label="USDC, USDT, ETH, SOL, TRX and TON from Base, BNB Chain, Ethereum, Solana, Tron and TON stream into one QIE in your wallet, and go back out the same way."
        className="relative flex items-center justify-between rounded-[32px] border border-border bg-card px-6 py-10 shadow-[0_24px_60px_-36px_rgb(22_22_23/0.4)] sm:px-12"
      >
        <div className="z-10 flex flex-col gap-4">
          <Source source={SOURCES[0]} nodeRef={a} />
          <Source source={SOURCES[1]} nodeRef={b} />
          <Source source={SOURCES[2]} nodeRef={c} />
          <Source source={SOURCES[3]} nodeRef={d} />
          <Source source={SOURCES[4]} nodeRef={e} />
          <Source source={SOURCES[5]} nodeRef={f} />
        </div>
        <div className="z-10 flex flex-col items-center gap-2">
          <div ref={target} className="grid size-20 place-items-center rounded-full bg-ink shadow-[0_16px_40px_-16px_rgb(255_106_51/0.7)] sm:size-24">
            <img src="/logos/qie-mark.png" alt="" width={64} height={64} className="size-12 rounded-full bg-white p-1 sm:size-14" />
          </div>
          <span className="text-sm font-semibold">QIE in your wallet</span>
          <span className="max-w-[9rem] text-center text-xs text-muted-foreground">and back out to any of them</span>
        </div>
        <AnimatedBeam {...beam} fromRef={a} curvature={-50} delay={0} />
        <AnimatedBeam {...beam} fromRef={b} curvature={-30} delay={0.25} />
        <AnimatedBeam {...beam} fromRef={c} curvature={-10} delay={0.5} />
        <AnimatedBeam {...beam} fromRef={d} curvature={10} delay={0.75} />
        <AnimatedBeam {...beam} fromRef={e} curvature={30} delay={1} />
        <AnimatedBeam {...beam} fromRef={f} curvature={50} delay={1.25} />
      </div>
    </div>
  );
}

function Source({ source, nodeRef }: { source: (typeof SOURCES)[number]; nodeRef: React.RefObject<HTMLDivElement | null> }) {
  return (
    <div className="flex items-center gap-3">
      <div ref={nodeRef} className="relative size-12 rounded-full bg-white ring-1 ring-border sm:size-14">
        <img src={source.logo} alt="" width={56} height={56} className="size-full rounded-full object-contain p-1" />
        <img src={source.chain} alt="" width={20} height={20} className="absolute -bottom-0.5 -right-0.5 size-5 rounded-full bg-white ring-2 ring-card" />
      </div>
      <span className="hidden text-sm font-semibold sm:inline">{source.name}</span>
    </div>
  );
}
