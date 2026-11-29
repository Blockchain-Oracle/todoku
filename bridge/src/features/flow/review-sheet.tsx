"use client";

import { ChevronDown } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { formatUnits } from "viem";
import { useConnection } from "wagmi";

import { Button } from "@/components/ui/button";
import { ResponsiveSheet } from "@/components/ui/responsive-sheet";
import { TokenLogo } from "@/components/ui/token-logo";
import { clientEnv } from "@/config/env";
import { QIE_CHAIN_ID } from "@/config/qie";
import { findChain } from "@/engine/chains";
import type { Route } from "@/engine/route";
import { QIE_FAMILY, type Token } from "@/engine/tokens";
import { duration, RouteLegs } from "@/features/routes/route-row";
import { useQieName } from "@/features/wallets/use-qie-name";
import { celebrate, unlockSound } from "@/lib/feedback";
import { formatAmount, formatUsd, shortAddress } from "@/lib/format";

import type { LocalTransfer } from "./local-store";
import { StepList } from "./step-list";
import { useRunner } from "./use-runner";

/** A new quote more than this much worse than the one on screen must be accepted first (Uniswap's 1%, 06 §6). */
const ACCEPT_BELOW = 0.99;

function Amount({ label, value, symbol, logo, chainId }: { label: string; value: string; symbol: string; logo?: string; chainId: number }) {
  const chain = findChain(chainId);
  return (
    <div className="flex items-center justify-between gap-3">
      <div>
        <div className="text-sm text-muted-foreground">{label}</div>
        <div className="font-display text-3xl font-semibold tracking-[-0.04em]">
          {value} <span className="text-second">{symbol}</span>
        </div>
        <div className="text-sm text-muted-foreground">on {chain?.name}</div>
      </div>
      <TokenLogo logo={logo} symbol={symbol} chain={chain} size={44} />
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 py-2 text-sm">
      <span className="text-muted-foreground">{label}</span>
      <span className="text-right">{children}</span>
    </div>
  );
}

/**
 * Review → steps → done in one modal that never closes between steps (fidelity surfaces §4). The quote is refreshed
 * at Start; a price more than 1% worse waits for "Accept new price".
 */
export function ReviewSheet({
  open,
  onOpenChange,
  route,
  from,
  amountText,
  rawAmount,
  requote,
  resumeLocal,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  route?: Route;
  from?: Token;
  amountText: string;
  rawAmount: bigint;
  requote: () => Promise<Route | undefined>;
  /** Continue a saved transfer instead of reviewing a new one. */
  resumeLocal?: LocalTransfer;
}) {
  const { address, connector } = useConnection();
  const name = useQieName(address);
  const runner = useRunner();
  const [showFees, setShowFees] = useState(false);
  const [pending, setPending] = useState<Route | null>(null);
  const [starting, setStarting] = useState(false);
  const qie = (r: Route) => formatAmount(Number(formatUnits(r.qieOut, 18)));
  const feesUsd = route ? route.costs.reduce((s, c) => s + c.usd, 0) : 0;
  const busy = runner.phase === "running";

  const resumed = useRef<string | null>(null);
  useEffect(() => {
    if (open && resumeLocal && resumed.current !== resumeLocal.id) {
      resumed.current = resumeLocal.id;
      unlockSound();
      runner.resume(resumeLocal);
    }
  }, [open, resumeLocal, runner]);

  useEffect(() => {
    if (runner.phase === "done") celebrate("success");
    if (runner.phase === "failed" || runner.phase === "refunded") celebrate("attention");
  }, [runner.phase]);

  async function startWith(r: Route) {
    if (!from) return;
    unlockSound();
    setPending(null);
    runner.start(r, from, amountText, rawAmount);
  }

  async function onStart() {
    if (!route) return;
    setStarting(true);
    try {
      const fresh = await requote();
      if (!fresh) return;
      if (Number(fresh.qieOut) < Number(route.qieOut) * ACCEPT_BELOW) setPending(fresh);
      else await startWith(fresh);
    } finally {
      setStarting(false);
    }
  }

  const close = (next: boolean) => {
    if (busy) return; // never closes mid-transfer: the steps keep going and need you
    if (!next && runner.phase !== "review") runner.reset();
    onOpenChange(next);
  };

  const title = runner.phase === "review" ? "Review" : runner.phase === "done" ? "QIE arrived" : runner.phase === "refunded" ? "Refunded" : "Bridging to QIE";

  return (
    <ResponsiveSheet open={open} onOpenChange={close} title={title}>
      {runner.phase === "review" && resumeLocal ? (
        <p className="py-6 text-center text-sm text-muted-foreground">Picking up where you left off…</p>
      ) : runner.phase === "review" && route && from ? (
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-3 rounded-[22px] bg-secondary/60 p-4">
            <Amount label="You send" value={amountText} symbol={from.symbol} logo={from.logo} chainId={from.chainId} />
            <Amount label="You get" value={qie(route)} symbol="QIE" logo={QIE_FAMILY[0].logo} chainId={QIE_CHAIN_ID} />
          </div>
          <div className="divide-y divide-border">
            <Row label="Route">
              <span className="inline-flex items-center gap-2">
                <RouteLegs route={route} /> via {findChain(route.legs[1].fromChainId)?.name}
              </span>
            </Row>
            <Row label="Time">{duration(route.etaSeconds)}</Row>
            <Row label="Signatures">
              {route.signatures} in {connector?.name ?? "your wallet"}
            </Row>
            <Row label="You get at least">{formatAmount(Number(formatUnits(route.qieOutMin, 18)))} QIE</Row>
            <div className="py-2 text-sm">
              <button type="button" className="flex w-full items-center justify-between" onClick={() => setShowFees((v) => !v)} aria-expanded={showFees}>
                <span className="text-muted-foreground">Fees</span>
                <span className="inline-flex items-center gap-1">
                  {formatUsd(feesUsd)} <ChevronDown aria-hidden className={`size-4 transition-transform ${showFees ? "rotate-180" : ""}`} />
                </span>
              </button>
              {showFees ? (
                <ul className="mt-2 flex flex-col gap-1 rounded-2xl bg-secondary/60 p-3">
                  {route.costs.map((c) => (
                    <li key={c.label} className="flex justify-between text-muted-foreground">
                      <span>{c.label}</span>
                      <span className="font-mono">{c.usd === 0 ? "$0" : formatUsd(c.usd)}</span>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
            <Row label="To">{name ?? (address ? shortAddress(address) : "")} on QIE</Row>
            <Row label="If a leg fails">
              <span className="block max-w-64 text-muted-foreground">Relay refunds you on {findChain(from.chainId)?.name}. Once WQIE arrives it&apos;s in your wallet, and you can finish later.</span>
            </Row>
          </div>
          {pending ? (
            <div className="flex items-center justify-between gap-3 rounded-2xl bg-warning p-3 text-sm text-warning-foreground">
              <span>The price moved: you&apos;d get {qie(pending)} QIE instead of {qie(route)}.</span>
              <Button size="sm" onClick={() => void startWith(pending)}>
                Accept
              </Button>
            </div>
          ) : null}
          <Button className="h-14 rounded-[22px] text-base" disabled={starting || Boolean(pending)} onClick={() => void onStart()}>
            {starting ? "Checking the price…" : "Start"}
          </Button>
        </div>
      ) : (
        <div className="flex flex-col gap-5">
          <StepList steps={runner.steps} />
          {runner.phase === "failed" ? (
            <Button className="h-12 rounded-[22px]" onClick={runner.retry}>
              Try again
            </Button>
          ) : null}
          {runner.phase === "done" || runner.phase === "refunded" ? (
            <div className="flex flex-col gap-2">
              {runner.phase === "done" ? (
                <Button asChild className="h-12 rounded-[22px]">
                  <a href={`${clientEnv.NEXT_PUBLIC_TODOKU_URL}/app`}>Pay a bill with it</a>
                </Button>
              ) : null}
              <Button variant="secondary" className="h-12 rounded-[22px]" onClick={() => close(false)}>
                {runner.phase === "done" ? "Bridge again" : "Close"}
              </Button>
            </div>
          ) : null}
          {runner.transfer ? (
            <a className="text-center font-mono text-xs text-muted-foreground underline-offset-2 hover:underline" href={`/t/${runner.transfer.id}`} target="_blank" rel="noreferrer">
              Track this transfer · /t/{runner.transfer.id}
            </a>
          ) : null}
        </div>
      )}
    </ResponsiveSheet>
  );
}
