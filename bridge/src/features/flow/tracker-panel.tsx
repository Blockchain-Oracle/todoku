"use client";

import { ArrowRight, Check, Copy } from "lucide-react";
import { useEffect } from "react";

import { Button } from "@/components/ui/button";
import { TokenLogo } from "@/components/ui/token-logo";
import { clientEnv } from "@/config/env";
import { QIE_CHAIN_ID } from "@/config/qie";
import { findChain } from "@/engine/chains";
import { logoFor } from "@/engine/pairs";
import { QIE_FAMILY } from "@/engine/tokens";
import { useCopy } from "@/hooks/use-copy";
import { celebrate } from "@/lib/feedback";
import { formatAmount } from "@/lib/format";
import { cn } from "@/lib/utils";

import { StepList } from "./step-list";
import type { Runner } from "./use-runner";

const QIE_LOGO = QIE_FAMILY[0].logo;

/**
 * The card, once a transfer starts (Hashi's tracker on the page): the trip, every step live, and what to do next.
 * Leaving the page loses nothing: the server keeps the record and Activity reopens it here.
 */
export function TrackerPanel({ runner, onNew }: { runner: Runner; onNew: () => void }) {
  const { meta, phase, steps } = runner;
  const { copy, copied } = useCopy();

  useEffect(() => {
    if (phase === "done") celebrate("success");
    if (phase === "failed" || phase === "refunded") celebrate("attention");
  }, [phase]);

  if (!meta) return null;
  const target = meta.to;
  const symbol = target ? target.symbol : meta.deliver === "wqie" ? "WQIE" : "QIE";
  const got = formatAmount(Number(meta.qie) / 10 ** (target?.decimals ?? 18));
  const outward = Boolean(target && target.chainId !== QIE_CHAIN_ID);
  const local = Boolean(target && target.chainId === QIE_CHAIN_ID && meta.fromChainId === QIE_CHAIN_ID);
  const title =
    phase === "done"
      ? `${symbol} arrived`
      : phase === "refunded"
        ? "Refunded"
        : phase === "failed"
          ? "Stopped"
          : local
            ? `Swapping on QIE`
            : outward
              ? `Bridging to ${findChain(target!.chainId)?.name}`
              : "Bridging to QIE";
  const trackUrl = `${clientEnv.NEXT_PUBLIC_APP_URL}/t/${meta.id}`;
  const done = steps.filter((s) => s.state === "done" || s.state === "skipped").length;

  return (
    <div className="flex flex-col gap-4 p-3">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-display text-2xl font-semibold tracking-[-0.04em]">{title}</h2>
        <span
          className={cn(
            "inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full px-3 font-mono text-xs",
            phase === "done" ? "bg-mint text-success-ink" : phase === "failed" ? "bg-warning text-warning-foreground" : phase === "refunded" ? "bg-sky" : "bg-secondary",
          )}
        >
          {phase === "running" ? <span aria-hidden className="size-1.5 animate-pulse rounded-full bg-live" /> : null}
          {phase === "done" ? <Check aria-hidden className="size-3" /> : null}
          {done}/{steps.length}
        </span>
      </div>

      <div className="flex items-center gap-2 rounded-[18px] bg-secondary/60 px-3 py-2.5">
        <TokenLogo logo={meta.fromLogo ?? logoFor(meta.fromChainId, "", meta.fromSymbol)} symbol={meta.fromSymbol} chain={findChain(meta.fromChainId)} size={28} />
        <span className="truncate font-display text-lg font-semibold tracking-[-0.03em] tabular-nums">
          {meta.fromAmountText} <span className="text-muted-foreground">{meta.fromSymbol}</span>
        </span>
        <ArrowRight aria-hidden className="mx-1 size-4 shrink-0 text-muted-foreground" />
        <TokenLogo logo={target?.logo ?? QIE_LOGO} symbol={symbol} chain={findChain(target?.chainId ?? QIE_CHAIN_ID)} size={28} wrapped={target?.wrapped ?? meta.deliver === "wqie"} />
        <span className="truncate font-display text-lg font-semibold tracking-[-0.03em] tabular-nums">
          {phase === "done" ? "" : "≈ "}
          {got} <span className="text-muted-foreground">{symbol}</span>
        </span>
      </div>

      <StepList steps={steps} walletName={runner.wallet.name} walletIcon={runner.wallet.icon} />

      {phase === "failed" ? (
        <div className="grid grid-cols-2 gap-2">
          <Button className="h-14 rounded-[22px] text-base" onClick={runner.retry}>
            Try again
          </Button>
          {/* A transfer that already moved money keeps going on the server and stays in Activity. */}
          <Button variant="secondary" className="h-14 rounded-[22px] text-base" onClick={onNew}>
            Start over
          </Button>
        </div>
      ) : null}
      {phase === "done" ? (
        <div className="grid grid-cols-2 gap-2">
          <Button asChild className="h-14 rounded-[22px] text-base">
            <a href={`${clientEnv.NEXT_PUBLIC_TODOKU_URL}/app`}>{outward ? "Todoku" : "Pay a bill"}</a>
          </Button>
          <Button variant="secondary" className="h-14 rounded-[22px] text-base" onClick={onNew}>
            Bridge again
          </Button>
        </div>
      ) : null}
      {phase === "refunded" ? (
        <Button variant="secondary" className="h-14 rounded-[22px] text-base" onClick={onNew}>
          Start over
        </Button>
      ) : null}

      {runner.transfer ? (
      <div className="flex items-center justify-between gap-3 border-t border-border pt-3 font-mono text-xs text-muted-foreground">
        <a href={`/t/${meta.id}`} className="truncate underline-offset-2 hover:text-foreground hover:underline">
          /t/{meta.id}
        </a>
        <button type="button" onClick={() => copy(trackUrl)} className="inline-flex shrink-0 items-center gap-1 hover:text-foreground">
          {copied ? <Check aria-hidden className="size-3.5" /> : <Copy aria-hidden className="size-3.5" />}
          {copied ? "Copied" : "Copy link"}
        </button>
      </div>
      ) : null}
    </div>
  );
}
