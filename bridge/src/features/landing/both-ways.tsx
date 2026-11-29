"use client";

import { BadgeCheck } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { useEffect, useState } from "react";

import { LogoImage, TokenLogo } from "@/components/ui/token-logo";
import { EVM_SOURCE_CHAINS, findChain } from "@/engine/chains";
import { QIE_SIDE } from "@/engine/pairs";
import { cn } from "@/lib/utils";

/**
 * Back out, shown as real exits: QIE's own tokens on the left, the seven chains on the right, and a line drawn between
 * the pair in play, one route after another, with how it travels. Every pair here is a route the app offers.
 */

const EXITS: { from: string; chainId: number; get: string; via: string }[] = [
  { from: "QIE", chainId: 8453, get: "USDC", via: "QIE Bridge, then Relay" },
  { from: "QUSDC", chainId: 1, get: "USDC", via: "QIE's QUSDC vault and bridge" },
  { from: "WBNB", chainId: 56, get: "BNB", via: "QIE Bridge, home to BNB Chain" },
  { from: "WETH", chainId: 1, get: "ETH", via: "QIE Bridge, home to Ethereum" },
  { from: "QIE", chainId: 42161, get: "ETH", via: "QIE Bridge, then Relay" },
  { from: "wUSDT.eth", chainId: 1, get: "USDT", via: "QIE's stable bridge" },
  { from: "WQIE", chainId: 137, get: "USDC", via: "Unwrap, QIE Bridge, then Relay" },
];
const ROW = 52;

export function BothWaysStage() {
  const still = useReducedMotion() ?? false;
  const [i, setI] = useState(0);
  useEffect(() => {
    if (still) return;
    const id = setInterval(() => setI((n) => (n + 1) % EXITS.length), 2_600);
    return () => clearInterval(id);
  }, [still]);
  const exit = EXITS[i];
  const left = QIE_SIDE.findIndex((t) => t.symbol === exit.from);
  const right = EVM_SOURCE_CHAINS.findIndex((c) => c.id === exit.chainId);
  const rows = Math.max(QIE_SIDE.length, EVM_SOURCE_CHAINS.length);
  const h = rows * ROW;
  const y1 = left * ROW + ROW / 2;
  const y2 = right * ROW + ROW / 2;
  const fromToken = QIE_SIDE[left];
  const chain = findChain(exit.chainId);

  return (
    <div className="rounded-[1.75rem] bg-card p-4 ring-1 ring-border sm:p-6">
      <div className="grid grid-cols-[minmax(0,1fr)_minmax(2.5rem,0.8fr)_minmax(0,1fr)] items-start">
        <ul aria-label="From QIE" className="flex flex-col">
          {QIE_SIDE.map((t, n) => (
            <li
              key={t.symbol}
              style={{ height: ROW }}
              className={cn("flex items-center gap-2.5 rounded-2xl px-2 transition-colors duration-300", n === left ? "bg-secondary" : "opacity-55")}
            >
              <TokenLogo logo={t.logo} symbol={t.symbol} size={30} wrapped={t.wrapped} />
              <span className="min-w-0 truncate text-sm font-semibold">{t.symbol}</span>
              <BadgeCheck aria-label="QIE's own token" className="ml-auto size-4 shrink-0 text-success-ink max-sm:hidden" />
            </li>
          ))}
        </ul>
        <svg viewBox={`0 0 100 ${h}`} preserveAspectRatio="none" className="block w-full" style={{ height: h }} aria-hidden>
          <motion.path
            key={i}
            d={`M0 ${y1} C50 ${y1} 50 ${y2} 100 ${y2}`}
            fill="none"
            stroke="var(--live)"
            strokeWidth="2.5"
            vectorEffect="non-scaling-stroke"
            initial={{ pathLength: still ? 1 : 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: 0.7, ease: "easeOut" }}
          />
        </svg>
        <ul aria-label="To" className="flex flex-col">
          {EVM_SOURCE_CHAINS.map((c, n) => (
            <li
              key={c.id}
              style={{ height: ROW }}
              className={cn("flex items-center justify-end gap-2.5 rounded-2xl px-2 transition-colors duration-300", n === right ? "bg-secondary" : "opacity-55")}
            >
              <span className="min-w-0 truncate text-right text-sm font-semibold">{c.name}</span>
              <LogoImage src={c.logo} symbol={c.name} size={30} />
            </li>
          ))}
        </ul>
      </div>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4" aria-live="polite">
        <span className="flex items-center gap-2 font-display text-xl font-semibold tracking-[-0.03em]">
          <TokenLogo logo={fromToken?.logo} symbol={exit.from} size={26} wrapped={fromToken?.wrapped} />
          {exit.from} <span className="text-muted-foreground">→</span> {exit.get} on {chain?.name}
        </span>
        <span className="font-mono text-[11px] uppercase tracking-[0.06em] text-muted-foreground">{exit.via}</span>
      </div>
    </div>
  );
}
