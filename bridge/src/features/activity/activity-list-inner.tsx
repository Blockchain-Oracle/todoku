"use client";

import { useAppKit } from "@reown/appkit/react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { useState } from "react";
import { formatUnits } from "viem";
import { useConnection } from "wagmi";

import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Skeleton } from "@/components/ui/skeleton";
import { TokenLogo } from "@/components/ui/token-logo";
import { QIE_CHAIN_ID } from "@/config/qie";
import { findChain } from "@/engine/chains";
import { logoFor } from "@/engine/pairs";
import { QIE_FAMILY } from "@/engine/tokens";
import { isOpen, type ServerTransfer } from "@/features/flow/api";
import { canContinue, stateLabel } from "@/features/track/transfer-steps";
import { useNow } from "@/hooks/use-now";
import { formatAmount } from "@/lib/format";
import { cn } from "@/lib/utils";

import { useActivity } from "./use-activity";

function ago(iso: string, now: number): string {
  const s = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  if (s < 60) return "just now";
  if (s < 3_600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86_400) return `${Math.floor(s / 3_600)} h ago`;
  return new Date(iso).toLocaleDateString();
}

function Row({ t, now }: { t: ServerTransfer; now: number }) {
  const label = stateLabel(t);
  const sent = formatAmount(Number(formatUnits(BigInt(t.from.amount), t.from.decimals)));
  const got = formatAmount(Number(formatUnits(BigInt(t.releasedQie ?? t.quotedQie), t.to?.decimals ?? 18)));
  const symbol = t.to?.symbol ?? (t.deliver === "wqie" ? "WQIE" : "QIE");
  const action = canContinue(t);
  return (
    <li>
      <a href={action ? `/?t=${t.id}` : `/t/${t.id}`} className="flex items-center gap-3 rounded-[22px] border border-border bg-card px-4 py-3 transition-colors hover:bg-secondary/60">
        <span className="flex shrink-0 items-center">
          <TokenLogo logo={logoFor(t.from.chainId, t.from.token, t.from.symbol)} symbol={t.from.symbol} chain={findChain(t.from.chainId)} size={32} />
          <span className="-ml-2 rounded-full ring-2 ring-card">
            <TokenLogo logo={t.to ? logoFor(t.to.chainId, t.to.token, t.to.symbol) : QIE_FAMILY[0].logo} symbol={symbol} chain={findChain(t.to?.chainId ?? QIE_CHAIN_ID)} size={32} wrapped={symbol === "WQIE"} />
          </span>
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5 truncate font-medium tabular-nums">
            {sent} {t.from.symbol} <ArrowRight aria-hidden className="size-3.5 shrink-0 text-muted-foreground" /> {t.state === "done" ? "" : "≈ "}
            {got} {symbol}
          </span>
          <span className="block truncate text-xs text-muted-foreground">
            {findChain(t.from.chainId)?.name} → {findChain(t.to?.chainId ?? QIE_CHAIN_ID)?.name} · {ago(t.createdAt, now)}
          </span>
        </span>
        <span
          className={cn(
            "inline-flex h-7 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 text-xs font-medium",
            label.tone === "done" && "bg-mint text-success-ink",
            label.tone === "refund" && "bg-sky",
            label.tone === "warn" && "bg-warning text-warning-foreground",
            label.tone === "live" && "bg-secondary",
          )}
        >
          {label.tone === "live" ? <span aria-hidden className="size-1.5 animate-pulse rounded-full bg-live" /> : null}
          {action ? "Continue" : label.text}
        </span>
      </a>
    </li>
  );
}

/** Your transfers, from the server's record (any browser), newest first; the ones waiting on you lead to the card. */
export default function ActivityListInner() {
  const { address } = useConnection();
  const { open } = useAppKit();
  const { transfers, loading } = useActivity(address);
  const [filter, setFilter] = useState("all");
  const now = useNow(30_000);

  if (!address) {
    return (
      <div className="flex flex-col items-center gap-4 rounded-[28px] border border-dashed border-border px-6 py-12 text-center">
        <p className="text-muted-foreground">Connect the wallet you bridged with to see its transfers.</p>
        <Button className="h-12 rounded-full px-6" onClick={() => void open({ view: "Connect", namespace: "eip155" })}>
          Connect wallet
        </Button>
      </div>
    );
  }
  if (loading) return <Skeleton className="h-40 rounded-[22px]" />;
  if (!transfers.length) {
    return (
      <div className="flex flex-col items-center gap-4 rounded-[28px] border border-dashed border-border px-6 py-12 text-center">
        <p className="text-muted-foreground">No transfers from this wallet yet.</p>
        <Button asChild className="h-12 rounded-full px-6">
          <Link href="/">Bridge to QIE</Link>
        </Button>
      </div>
    );
  }
  const openCount = transfers.filter(isOpen).length;
  const shown = filter === "open" ? transfers.filter(isOpen) : transfers;
  return (
    <div className="flex flex-col gap-4">
      {openCount ? (
        <SegmentedControl
          label="Show"
          value={filter}
          onValueChange={setFilter}
          options={[
            { value: "all", label: `All ${transfers.length}` },
            { value: "open", label: `In progress ${openCount}` },
          ]}
        />
      ) : null}
      <ul className="flex flex-col gap-2">
        {shown.map((t) => (
          <Row key={t.id} t={t} now={now} />
        ))}
      </ul>
    </div>
  );
}
