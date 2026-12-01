"use client";

import { ArrowRight, Check, Copy, Loader2, ShieldCheck, TriangleAlert } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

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

import { api } from "./api";
import { StepList } from "./step-list";
import type { Runner, StepState } from "./use-runner";
import { whereItStands } from "./where";

const QIE_LOGO = QIE_FAMILY[0].logo;

/**
 * The card, once a transfer starts: the trip, every step live, and what to do next.
 * Leaving the page loses nothing: the server keeps the record and Activity reopens it here.
 */
export function TrackerPanel({ runner, onNew }: { runner: Runner; onNew: () => void }) {
  const { meta, phase, steps } = runner;
  const { copy, copied } = useCopy();

  useEffect(() => {
    if (phase === "done") celebrate("success");
    if (phase === "failed" || phase === "refunded") celebrate("attention");
  }, [phase]);

  const where = whereItStands(steps, phase, Boolean(runner.transfer));
  // Stopped before anything left the wallet: it can be called off, so it no longer waits "in progress".
  const nothingSent = phase === "failed" && !steps.some((s) => s.tx || s.state === "done");
  const [cancelling, setCancelling] = useState(false);
  async function cancel() {
    setCancelling(true);
    try {
      if (runner.transfer) await api.cancel(runner.transfer.id, runner.transfer.user);
      onNew();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't cancel it. Try again.");
    } finally {
      setCancelling(false);
    }
  }
  const done = steps.filter((s) => s.state === "done" || s.state === "skipped").length;

  // The tab says where it stands, so a person in another tab sees it move.
  const liveLabel = where.live?.label;
  useEffect(() => {
    const original = document.title;
    return () => {
      document.title = original;
    };
  }, []);
  useEffect(() => {
    if (phase === "done") document.title = "✓ Delivered · Todoku Bridge";
    else if (phase === "failed") document.title = "Stopped · Todoku Bridge";
    else if (phase === "refunded") document.title = "Refunded · Todoku Bridge";
    else if (liveLabel) document.title = `${done}/${steps.length} · ${liveLabel}`;
  }, [phase, liveLabel, done, steps.length]);

  // A toast as each step lands; when a signature is needed, a toast and a low chime (only if the tab is in the back).
  const seen = useRef(new Map<string, StepState>());
  useEffect(() => {
    for (const st of steps) {
      const before = seen.current.get(st.id);
      if (before && before !== st.state) {
        if (st.state === "done" && st.who === "wait") toast.success(st.note ?? st.label);
        if (st.state === "active" && document.visibilityState === "hidden") {
          toast(`Your signature: ${st.label}`);
          celebrate("attention");
        }
      }
      seen.current.set(st.id, st.state);
    }
  }, [steps]);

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

      {/* Who holds it, what we wait for, and whether the tab can close (one line, the same words as the title). */}
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-1 text-sm">
        <span className="text-muted-foreground">{where.line}</span>
        {phase === "running" ? (
          <span className={cn("inline-flex items-center gap-1 font-medium", where.safeToClose ? "text-success-ink" : "text-foreground")}>
            {where.safeToClose ? <ShieldCheck aria-hidden className="size-4" /> : null}
            {where.safeToClose ? "Safe to close this tab" : "Keep this tab open"}
          </span>
        ) : null}
      </div>
      {runner.offline ? (
        <p role="status" className="flex items-start gap-2 rounded-[18px] bg-warning px-3.5 py-2.5 text-sm text-warning-foreground">
          <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
          Can&apos;t read the status right now · retrying. Your money is where the last step left it.
        </p>
      ) : null}

      <StepList steps={steps} walletName={runner.wallet.name} walletIcon={runner.wallet.icon} />

      {where.canCancel ? (
        <p className="px-1 text-sm text-muted-foreground">To cancel, reject it in {runner.wallet.name}. Nothing has been sent.</p>
      ) : null}

      {phase === "failed" ? (
        <div className="grid grid-cols-2 gap-2">
          <Button className="h-14 rounded-[22px] text-base" onClick={runner.retry}>
            Try again
          </Button>
          {/* Nothing sent: Cancel closes it. A transfer that already moved money keeps going on the server and stays in Activity. */}
          {nothingSent ? (
            <Button variant="secondary" className="h-14 rounded-[22px] text-base" disabled={cancelling} onClick={() => void cancel()}>
              {cancelling ? <Loader2 aria-hidden className="size-4 animate-spin" /> : null}
              Cancel
            </Button>
          ) : (
            <Button variant="secondary" className="h-14 rounded-[22px] text-base" onClick={onNew}>
              Start over
            </Button>
          )}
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
