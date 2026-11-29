"use client";

import { Check, PenLine, X } from "lucide-react";
import { motion } from "motion/react";

import { CircularProgress, CircularProgressIndicator, CircularProgressRange, CircularProgressTrack } from "@/components/ui/circular-progress";
import { findChain, txUrl } from "@/engine/chains";
import { useNow } from "@/hooks/use-now";
import { cn } from "@/lib/utils";

import type { StepView } from "./use-runner";
import { assetUrl } from "@/lib/asset";

const NODE = 36;

function clock(s: number): string {
  if (s < 60) return `${s}`;
  if (s < 3_600) return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  return `${Math.floor(s / 3_600)}h`;
}

function words(s: number): string {
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60);
  return s % 60 ? `${m} min ${s % 60} s` : `${m} min`;
}

/**
 * Honest time (fidelity rule 12) as the step's own node: a ring that empties toward the estimate with the seconds
 * left inside; past it the ring fills amber and counts up. No estimate → a spinning ring with the time so far.
 */
function TimerNode({ startedAt, eta }: { startedAt: number; eta?: number }) {
  const now = useNow(1_000);
  const elapsed = Math.max(0, Math.round((now - startedAt) / 1000));
  if (!eta) {
    return (
      <CircularProgress value={null} size={NODE} thickness={3}>
        <CircularProgressIndicator>
          <CircularProgressTrack className="text-border" />
          <CircularProgressRange className="text-foreground" />
        </CircularProgressIndicator>
        <span className="absolute inset-0 flex items-center justify-center font-mono text-[10px] tabular-nums">{clock(elapsed)}</span>
      </CircularProgress>
    );
  }
  const left = eta - elapsed;
  const over = left < 0;
  return (
    <CircularProgress value={over ? eta : Math.max(0, left)} max={eta} size={NODE} thickness={3} className={over ? "motion-safe:animate-pulse" : undefined}>
      <CircularProgressIndicator>
        <CircularProgressTrack className="text-border" />
        <CircularProgressRange className={cn("duration-1000 ease-linear", over ? "text-[#d99a1e]" : "text-foreground")} />
      </CircularProgressIndicator>
      <span className={cn("absolute inset-0 flex items-center justify-center font-mono text-[10px] tabular-nums", over && "text-warning-foreground")}>
        {over ? `+${clock(-left)}` : clock(left)}
      </span>
    </CircularProgress>
  );
}

/** Waiting on the user: the wallet's own icon, breathing, so nobody mistakes it for a stuck step. */
function WalletNode({ icon }: { icon?: string }) {
  return (
    <span className="relative flex size-9 items-center justify-center">
      <motion.span
        aria-hidden
        className="absolute inset-0 rounded-full bg-live/25"
        animate={{ scale: [1, 1.35, 1], opacity: [0.7, 0, 0.7] }}
        transition={{ duration: 1.8, repeat: Infinity, ease: "easeOut" }}
      />
      <span className="relative flex size-9 items-center justify-center rounded-full border-2 border-live bg-card">
        {icon ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={assetUrl(icon)} alt="" width={18} height={18} className="size-[18px]" />
        ) : (
          <PenLine aria-hidden className="size-4" />
        )}
      </span>
    </span>
  );
}

function Node({ step, walletIcon }: { step: StepView; walletIcon?: string }) {
  if (step.state === "active") return <WalletNode icon={walletIcon} />;
  if (step.state === "progress" && step.startedAt) return <TimerNode startedAt={step.startedAt} eta={step.etaSeconds} />;
  const chain = findChain(step.chainId);
  return (
    <span
      className={cn(
        "relative flex size-9 items-center justify-center rounded-full border bg-card",
        step.state === "done" && "border-success-ink/30 bg-mint",
        step.state === "failed" && "border-destructive bg-danger-surface",
        (step.state === "preview" || step.state === "skipped") && "border-border",
      )}
    >
      {step.state === "done" ? (
        <Check aria-hidden className="size-4 text-success-ink" />
      ) : step.state === "failed" ? (
        <X aria-hidden className="size-4 text-destructive" />
      ) : chain ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={assetUrl(chain.logo)} alt="" width={16} height={16} className={cn("size-4 rounded-[5px]", step.state === "skipped" ? "opacity-30" : "opacity-60 grayscale")} />
      ) : null}
    </span>
  );
}

/** The line under a live step: what you're waiting for, in words. */
function LiveLine({ step, walletName }: { step: StepView; walletName: string }) {
  const now = useNow(1_000);
  if (step.state === "active") return <span className="text-sm font-medium text-live">Confirm in {walletName}</span>;
  if (step.state !== "progress" || !step.startedAt) return null;
  const elapsed = Math.max(0, Math.round((now - step.startedAt) / 1000));
  if (!step.etaSeconds) return <span className="text-sm text-muted-foreground">Waiting · {words(elapsed)}</span>;
  const left = step.etaSeconds - elapsed;
  return left >= 0 ? (
    <span className="text-sm text-muted-foreground">About {words(left)} left</span>
  ) : (
    <span className="text-sm text-warning-foreground">{step.etaBy ? `${words(-left)} over ${step.etaBy}'s estimate` : `${words(-left)} longer than usual`}</span>
  );
}

/** `signer`: the badge on steps the sender signs ("you sign" on your own transfer, "sender signs" on someone else's). */
export function StepList({ steps, walletName = "your wallet", walletIcon, signer = "you sign" }: { steps: StepView[]; walletName?: string; walletIcon?: string; signer?: string }) {
  return (
    <ol className="flex flex-col">
      {steps.map((s, i) => {
        const chain = findChain(s.chainId);
        const live = s.state === "active" || s.state === "progress";
        const quiet = s.state === "preview" || s.state === "skipped";
        return (
          <li key={s.id} className="relative flex gap-3 pb-3 last:pb-0" aria-current={live ? "step" : undefined}>
            {i < steps.length - 1 ? (
              <span aria-hidden className={cn("absolute left-[17px] top-10 h-[calc(100%-2.75rem)] w-0.5 rounded-full", s.state === "done" ? "bg-success-ink/40" : "bg-border")} />
            ) : null}
            <span className="shrink-0">
              <Node step={s} walletIcon={walletIcon} />
            </span>
            <span className="flex min-h-9 min-w-0 flex-1 flex-col justify-center">
              <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <span className={cn("font-medium", quiet && "text-muted-foreground")}>{s.label}</span>
                {s.who === "you" && s.state !== "done" ? (
                  <span className="shrink-0 rounded-full bg-secondary px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider text-muted-foreground">{signer}</span>
                ) : null}
              </span>
              {live ? <LiveLine step={s} walletName={walletName} /> : null}
              {s.note && !(live && s.who === "you") ? <span className={cn("text-sm", s.state === "failed" ? "text-destructive" : "text-muted-foreground")}>{s.note}</span> : null}
              {s.tx && chain ? (
                <a className="w-fit font-mono text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline" href={txUrl(s.chainId, s.tx)} target="_blank" rel="noreferrer">
                  {s.tx.slice(0, 8)}…{s.tx.slice(-4)} · {chain.name} ↗
                </a>
              ) : null}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
