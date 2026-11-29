"use client";

import { useAppKit } from "@reown/appkit/react";
import { ArrowRight, Search } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { useConnection } from "wagmi";

import { Button } from "@/components/ui/button";
import { COPY } from "@/config/copy";
import { Skeleton } from "@/components/ui/skeleton";
import { TransferRows } from "@/features/explorer/list";
import { LogoImage } from "@/components/ui/token-logo";
import { EVM_SOURCE_CHAINS, findChain } from "@/engine/chains";
import { chainCode, transferRow } from "@/features/explorer/row";
import { Ticket } from "@/features/explorer/ticket";
import { isOpen, type ServerTransfer } from "@/features/flow/api";
import { canContinue } from "@/features/track/transfer-steps";
import { useNow } from "@/hooks/use-now";

import { useActivity } from "./use-activity";

/** In progress first, then today, then earlier: the way a wallet's history reads. */
function groupsOf(transfers: ServerTransfer[], now: number) {
  const startOfDay = new Date(now).setHours(0, 0, 0, 0);
  const open = transfers.filter(isOpen);
  const rest = transfers.filter((t) => !isOpen(t));
  return [
    { title: "In progress", items: open },
    { title: "Today", items: rest.filter((t) => new Date(t.createdAt).getTime() >= startOfDay) },
    { title: "Earlier", items: rest.filter((t) => new Date(t.createdAt).getTime() < startOfDay) },
  ].filter((g) => g.items.length);
}

/** Find any transfer without a wallet: a hash or an address goes to the explorer's search. */
function Lookup() {
  const router = useRouter();
  const [q, setQ] = useState("");
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (q.trim()) router.push(`/explorer?q=${encodeURIComponent(q.trim())}`);
      }}
      className="flex h-12 items-center gap-3 rounded-2xl bg-card pl-4 pr-1.5 ring-1 ring-border focus-within:ring-2 focus-within:ring-ring"
    >
      <Search aria-hidden className="size-4.5 shrink-0 text-muted-foreground" />
      <input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Find a transfer by tx hash or address"
        aria-label="Find a transfer by transaction hash or address"
        className="min-w-0 flex-1 bg-transparent text-[0.9375rem] outline-none placeholder:text-muted-foreground"
      />
      <button type="submit" aria-label="Search" disabled={!q.trim()} className="grid size-9 shrink-0 place-items-center rounded-xl bg-foreground text-background transition-opacity disabled:opacity-30">
        <ArrowRight aria-hidden className="size-4" />
      </button>
    </form>
  );
}

/** Every chain the bridge brings QIE from, one after another. */
const FROM_CHAINS = EVM_SOURCE_CHAINS.map((c) => c.id);
function CyclingCode() {
  const [i, setI] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setI((n) => (n + 1) % FROM_CHAINS.length), 2_000);
    return () => clearInterval(id);
  }, []);
  const chain = findChain(FROM_CHAINS[i]);
  return (
    <span className="flex items-center gap-2.5">
      <LogoImage key={chain?.id} src={chain?.logo} symbol={chain?.name ?? "?"} size={34} className="shrink-0 rounded-full" />
      <span className="font-display text-[2rem] font-bold leading-none tracking-[-0.04em] sm:text-[2.4rem]">{chainCode(FROM_CHAINS[i])}</span>
    </span>
  );
}

/** The last few transfers anyone made (the explorer's rows), so the page shows the bridge working. */
function LatestOnTheBridge() {
  const latest = useQuery({
    queryKey: ["latest-transfers"],
    queryFn: async () => {
      const response = await fetch("/api/transfers", { cache: "no-store" });
      if (!response.ok) throw new Error("latest");
      return ((await response.json()) as { transfers: ServerTransfer[] }).transfers.slice(0, 3).map(transferRow);
    },
    staleTime: 30_000,
    refetchInterval: 30_000,
  });
  const rows = latest.data ?? [];
  if (!rows.length) return null;
  return (
    <section className="flex flex-col gap-3">
      <div className="flex items-center justify-between px-1 font-mono text-[11px] uppercase tracking-[0.08em] text-muted-foreground">
        <span>Latest on the bridge</span>
        <Link href="/explorer" className="inline-flex items-center gap-1 hover:text-foreground">
          Explorer <ArrowRight aria-hidden className="size-3.5" />
        </Link>
      </div>
      <TransferRows rows={rows} />
    </section>
  );
}

/**
 * Before a wallet connects: a blank ticket waiting for its trip (any chain to QIE), with Connect on its stub, a way to
 * find any transfer by hash or address without connecting, and the latest transfers anyone made.
 */
function NotConnected({ onConnect }: { onConnect: () => void }) {
  return (
    <div className="flex flex-col gap-5">
      <div className="@container relative">
        <div className="relative grid rounded-[28px] bg-card ring-1 ring-border @xl:grid-cols-[minmax(0,1fr)_13rem]">
          <div className="flex flex-col gap-4 p-5 sm:p-6">
            <div className="flex items-start gap-3">
              <div className="flex flex-col gap-1">
                <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-muted-foreground">From · any chain</span>
                <CyclingCode />
              </div>
              <div aria-hidden className="relative flex min-w-10 flex-1 items-center self-center pt-3">
                <span className="h-px w-full border-t-2 border-dashed border-border" />
              </div>
              <div className="flex flex-col items-end gap-1 text-right">
                <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-muted-foreground">To · QIE</span>
                <span className="flex items-center gap-2.5">
                  <span className="font-display text-[2rem] font-bold leading-none tracking-[-0.04em] sm:text-[2.4rem]">QIE</span>
                  <LogoImage src="/tokens/qie.webp" symbol="QIE" size={34} className="shrink-0 rounded-full" />
                </span>
              </div>
            </div>
            <p className="text-[0.9375rem] text-muted-foreground">Connect the wallet you bridged with. Each transfer shows up here as a ticket you can pick up again.</p>
          </div>
          <div className="relative flex flex-col justify-center gap-3 border-t-2 border-dashed border-border p-5 sm:p-6 @xl:border-l-2 @xl:border-t-0">
            <span aria-hidden className="pointer-events-none absolute -left-3.5 -top-3.5 size-7 rounded-full bg-background" />
            <span aria-hidden className="pointer-events-none absolute -right-3.5 -top-3.5 size-7 rounded-full bg-background @xl:-bottom-3.5 @xl:-left-3.5 @xl:right-auto @xl:top-auto" />
            <Button className="h-12 w-full rounded-full" onClick={onConnect}>
              Connect wallet
            </Button>
          </div>
        </div>
      </div>
      <Lookup />
      <LatestOnTheBridge />
    </div>
  );
}

/** Your transfers, from the server's record (any browser), newest first, as tickets; yours to sign lead to the card. */
export default function ActivityListInner() {
  const { address } = useConnection();
  const { open } = useAppKit();
  const { transfers, loading, error, refetch } = useActivity(address);
  const now = useNow(30_000);
  const groups = useMemo(() => groupsOf(transfers, now), [transfers, now]);

  if (!address) return <NotConnected onConnect={() => void open({ view: "Connect", namespace: "eip155" })} />;
  if (loading) return <Skeleton className="h-44 rounded-[28px]" />;
  if (error) {
    return (
      <div role="alert" className="flex flex-col items-center gap-4 rounded-[28px] bg-warning px-6 py-12 text-center text-warning-foreground">
        <p>{COPY.activityUnread}</p>
        <Button variant="secondary" className="h-12 rounded-full px-6" onClick={() => void refetch()}>
          Try again
        </Button>
      </div>
    );
  }
  if (!transfers.length) {
    return (
      <div className="flex flex-col items-center gap-4 rounded-[28px] border-2 border-dashed border-border px-6 py-12 text-center">
        <p className="text-muted-foreground">No transfers from this wallet yet.</p>
        <Button asChild className="h-12 rounded-full px-6">
          <Link href="/app">Bridge to QIE</Link>
        </Button>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-8">
      {groups.map((g) => (
        <section key={g.title} className="flex flex-col gap-3">
          <h2 className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.08em] text-muted-foreground">
            {g.title === "In progress" ? <span aria-hidden className="size-1.5 animate-pulse rounded-full bg-live" /> : null}
            {g.title} <span className="opacity-60">{g.items.length}</span>
          </h2>
          <div className="flex flex-col gap-4">
            {g.items.map((t) => (
              <Ticket
                key={t.id}
                row={transferRow(t)}
                now={now}
                mine
                href={`/t/${t.id}`}
                action={
                  canContinue(t) ? (
                    <Button asChild className="h-11 w-full rounded-full">
                      <Link href={`/app?t=${t.id}`}>Continue</Link>
                    </Button>
                  ) : undefined
                }
              />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
