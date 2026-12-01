"use client";

import { Check, Link2 } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";

import { Skeleton } from "@/components/ui/skeleton";
import { transferRow } from "@/features/explorer/row";
import { Ticket } from "@/features/explorer/ticket";
import type { ServerTransfer } from "@/features/flow/api";
import { StepList } from "@/features/flow/step-list";
import { useCopy } from "@/hooks/use-copy";
import { useNow } from "@/hooks/use-now";
import { shortAddress } from "@/lib/format";

import { OwnerGate } from "./owner-gate";
import { canContinue, stepsFromTransfer } from "./transfer-steps";

const POLL_MS = 3_000;
const FINAL = new Set(["done", "refunded", "failed", "cancelled"]);

/**
 * /t/<id>: one transfer, live, on any device, no wallet. The same sides, route and status as its explorer and Activity
 * card, then the step timeline with each transaction. Polls until it reaches a final state.
 */
export function TrackView({ id }: { id: string }) {
  const [t, setT] = useState<ServerTransfer | null>(null);
  const [missing, setMissing] = useState(false);
  /** The server didn't answer (network or 5xx): say so and keep trying, never an endless skeleton. */
  const [unreachable, setUnreachable] = useState(false);
  const now = useNow(30_000);
  const { copy, copied } = useCopy();
  useEffect(() => {
    let stop = false;
    const tick = async () => {
      const response = await fetch(`/api/transfers/${id}`, { cache: "no-store" }).catch(() => null);
      if (response?.status === 404) return setMissing(true);
      if (response?.ok) {
        const next = (await response.json()) as ServerTransfer;
        if (!stop) {
          setT(next);
          setUnreachable(false);
        }
        if (FINAL.has(next.state)) return;
      } else if (!stop) {
        setUnreachable(true);
      }
      if (!stop) setTimeout(tick, POLL_MS);
    };
    void tick();
    return () => {
      stop = true;
    };
  }, [id]);

  if (missing) {
    // The same not-found state as the site's 404, with the two ways on.
    return (
      <div className="flex flex-col items-start gap-5 py-10">
        <h1 className="font-display text-[2.4rem] font-bold leading-[0.95] tracking-[-0.045em] sm:text-5xl">
          No transfer <span className="text-second">here.</span>
        </h1>
        <p className="max-w-[48ch] text-muted-foreground">
          Nothing was sent with this link. A transfer started in another browser shows here only once its first transaction is on chain; your wallet&apos;s
          transfers are in Activity.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button asChild className="h-12 rounded-full px-6">
            <Link href="/app">Open the bridge</Link>
          </Button>
          <Button asChild variant="secondary" className="h-12 rounded-full px-6">
            <Link href="/activity">Your transfers</Link>
          </Button>
        </div>
      </div>
    );
  }
  if (!t && unreachable)
    return <p className="rounded-[28px] bg-card p-6 text-muted-foreground ring-1 ring-border">Todoku Bridge&apos;s server didn&apos;t answer. Trying again every few seconds; the transfer itself carries on.</p>;
  if (!t) return <Skeleton className="h-72 w-full rounded-[28px]" />;
  const row = transferRow(t);
  return (
    <div className="flex flex-col gap-4">
      {/* The same ticket as in Activity, bigger; each transaction is linked once, on its step below. */}
      <OwnerGate user={t.user}>{(mine) => <Ticket row={row} now={now} mine={mine} big />}</OwnerGate>

      {/* The sender's own wallet can continue; anyone else watches the same steps, worded for the sender. */}
      <OwnerGate user={t.user}>
        {(mine) => (
          <div className="flex flex-col gap-4 rounded-[28px] bg-card p-5 ring-1 ring-border sm:p-6">
            <StepList steps={stepsFromTransfer(t, mine)} signer={mine ? "you sign" : "sender signs"} />
            {mine && canContinue(t) ? (
              <a href={`/app?t=${t.id}`} className="inline-flex h-14 items-center justify-center rounded-[22px] bg-primary text-base font-semibold text-primary-foreground hover:bg-primary/90">
                Continue
              </a>
            ) : null}
          </div>
        )}
      </OwnerGate>

      <div className="flex flex-wrap items-center justify-between gap-3 px-1">
        <p className="font-mono text-xs text-muted-foreground">
          {shortAddress(t.user)} · {new Date(t.createdAt).toLocaleString()}
        </p>
        <button
          type="button"
          onClick={() => void copy(window.location.href)}
          className="inline-flex h-10 items-center gap-2 rounded-full bg-secondary px-4 text-sm font-medium transition-colors hover:bg-foreground hover:text-background"
        >
          {copied ? <Check aria-hidden className="size-4" /> : <Link2 aria-hidden className="size-4" />}
          {copied ? "Copied" : "Copy link"}
        </button>
      </div>
    </div>
  );
}
