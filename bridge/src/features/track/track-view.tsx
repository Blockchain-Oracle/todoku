"use client";

import { useEffect, useState } from "react";
import { formatUnits } from "viem";

import { Skeleton } from "@/components/ui/skeleton";
import { TokenLogo } from "@/components/ui/token-logo";
import { QIE_CHAIN_ID } from "@/config/qie";
import { findChain } from "@/engine/chains";
import { logoFor } from "@/engine/pairs";
import { QIE_FAMILY } from "@/engine/tokens";
import type { ServerTransfer } from "@/features/flow/api";
import { StepList } from "@/features/flow/step-list";
import { formatAmount, shortAddress } from "@/lib/format";
import { cn } from "@/lib/utils";

import { canContinue, stateLabel, stepsFromTransfer } from "./transfer-steps";

const POLL_MS = 3_000;
const FINAL = new Set(["done", "refunded", "failed"]);

/** /t/<id>: one transfer, live, on any device, no wallet. Polls until it reaches a final state. */
export function TrackView({ id }: { id: string }) {
  const [t, setT] = useState<ServerTransfer | null>(null);
  const [missing, setMissing] = useState(false);
  useEffect(() => {
    let stop = false;
    const tick = async () => {
      const response = await fetch(`/api/transfers/${id}`, { cache: "no-store" }).catch(() => null);
      if (response?.status === 404) return setMissing(true);
      if (response?.ok) {
        const next = (await response.json()) as ServerTransfer;
        if (!stop) setT(next);
        if (FINAL.has(next.state)) return;
      }
      if (!stop) setTimeout(tick, POLL_MS);
    };
    void tick();
    return () => {
      stop = true;
    };
  }, [id]);

  if (missing) return <p className="text-muted-foreground">No transfer with this link. It may have been started in another browser before it was sent.</p>;
  if (!t) return <Skeleton className="h-72 w-full rounded-[28px]" />;
  const label = stateLabel(t);
  const sent = formatAmount(Number(formatUnits(BigInt(t.from.amount), t.from.decimals)));
  const got = formatAmount(Number(formatUnits(BigInt(t.releasedQie ?? t.quotedQie), t.to?.decimals ?? 18)));
  const symbol = t.to?.symbol ?? (t.deliver === "wqie" ? "WQIE" : "QIE");
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center gap-4">
        <span className="inline-flex items-center gap-2">
          <TokenLogo logo={logoFor(t.from.chainId, t.from.token, t.from.symbol)} symbol={t.from.symbol} chain={findChain(t.from.chainId)} size={40} />
          <span className="font-display text-2xl font-semibold tracking-[-0.04em]">
            {sent} {t.from.symbol}
          </span>
        </span>
        <span aria-hidden className="text-muted-foreground">
          →
        </span>
        <span className="inline-flex items-center gap-2">
          <TokenLogo logo={t.to ? logoFor(t.to.chainId, t.to.token, t.to.symbol) : QIE_FAMILY[0].logo} symbol={symbol} chain={findChain(t.to?.chainId ?? QIE_CHAIN_ID)} size={40} wrapped={symbol === "WQIE"} />
          <span className="font-display text-2xl font-semibold tracking-[-0.04em]">
            {t.state === "done" ? "" : "≈ "}
            {got} {symbol}
          </span>
        </span>
        <span
          className={cn(
            "rounded-full px-3 py-1 text-sm font-medium",
            label.tone === "done" && "bg-mint text-success-ink",
            label.tone === "refund" && "bg-sky text-foreground",
            label.tone === "warn" && "bg-warning text-warning-foreground",
            label.tone === "live" && "bg-secondary",
          )}
        >
          {label.tone === "live" ? <span aria-hidden className="mr-1.5 inline-block size-2 animate-pulse rounded-full bg-live" /> : null}
          {label.text}
        </span>
      </div>
      <div className="flex flex-col gap-4 rounded-[28px] border border-border bg-card p-5">
        <StepList steps={stepsFromTransfer(t)} />
        {canContinue(t) ? (
          <a href={`/?t=${t.id}`} className="inline-flex h-14 items-center justify-center rounded-[22px] bg-primary text-base font-semibold text-primary-foreground hover:bg-primary/90">
            Continue with this wallet
          </a>
        ) : null}
      </div>
      <p className="font-mono text-xs text-muted-foreground">
        {shortAddress(t.user)} · started {new Date(t.createdAt).toLocaleString()} · {t.id}
      </p>
    </div>
  );
}
