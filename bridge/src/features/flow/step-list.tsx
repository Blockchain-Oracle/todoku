"use client";

import { Check, LoaderCircle, X } from "lucide-react";
import { useEffect, useState } from "react";

import { findChain, txUrl } from "@/engine/chains";
import { cn } from "@/lib/utils";

import type { StepView } from "./use-runner";

/** Honest time (fidelity rule 12): count down to the estimate, then count up in amber, never a fake countdown. */
function Timer({ startedAt, eta }: { startedAt: number; eta?: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1_000);
    return () => clearInterval(t);
  }, []);
  const elapsed = Math.max(0, Math.round((now - startedAt) / 1000));
  const fmt = (s: number) => (s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, "0")}s`);
  if (!eta) return <span className="font-mono text-xs text-muted-foreground">{fmt(elapsed)}</span>;
  const left = eta - elapsed;
  return left >= 0 ? (
    <span className="font-mono text-xs text-muted-foreground">~{fmt(left)}</span>
  ) : (
    <span className="font-mono text-xs text-warning-foreground">+{fmt(-left)}</span>
  );
}

function Dot({ state }: { state: StepView["state"] }) {
  if (state === "done") return <Check aria-hidden className="size-4 text-success-ink" />;
  if (state === "failed") return <X aria-hidden className="size-4 text-destructive" />;
  if (state === "progress") return <LoaderCircle aria-hidden className="size-4 animate-spin" />;
  if (state === "active") return <span aria-hidden className="size-2.5 animate-pulse rounded-full bg-live" />;
  return <span aria-hidden className={cn("size-2 rounded-full", state === "skipped" ? "bg-border" : "bg-muted-foreground/40")} />;
}

export function StepList({ steps }: { steps: StepView[] }) {
  return (
    <ol className="flex flex-col">
      {steps.map((s, i) => {
        const chain = findChain(s.chainId);
        return (
          <li key={s.id} className="relative flex gap-3 pb-4 last:pb-0" aria-current={s.state === "active" || s.state === "progress" ? "step" : undefined}>
            {i < steps.length - 1 ? <span aria-hidden className="absolute left-[11px] top-7 h-[calc(100%-1.5rem)] w-px bg-border" /> : null}
            <span className={cn("mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full border bg-card", s.state === "done" && "border-success bg-mint", s.state === "failed" && "border-destructive")}>
              <Dot state={s.state} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-2">
                <span className={cn("font-medium", (s.state === "preview" || s.state === "skipped") && "text-muted-foreground")}>{s.label}</span>
                {s.who === "you" ? <span className="rounded-full bg-secondary px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-wider text-muted-foreground">you sign</span> : null}
                <span className="ml-auto">{(s.state === "progress" || s.state === "active") && s.startedAt ? <Timer startedAt={s.startedAt} eta={s.etaSeconds} /> : null}</span>
              </span>
              {s.note ? <span className={cn("block text-sm", s.state === "failed" ? "text-destructive" : "text-muted-foreground")}>{s.note}</span> : null}
              {s.tx && chain ? (
                <a className="font-mono text-xs text-muted-foreground underline-offset-2 hover:underline" href={txUrl(s.chainId, s.tx)} target="_blank" rel="noreferrer">
                  {s.tx.slice(0, 10)}… on {chain.name}
                </a>
              ) : null}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
