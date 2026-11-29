"use client";

import { useQuery } from "@tanstack/react-query";

import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { LogoImage } from "@/components/ui/token-logo";
import { findChain } from "@/engine/chains";
import { cn } from "@/lib/utils";

interface Lanes {
  bsc: { paused: boolean | null; reserveQie: string | null };
  eth: { inLeftQie: string | null; reserveQie: string | null };
  services?: { relay: boolean; qiedex: boolean };
}

type Health = "up" | "partial" | "down" | "checking";
const DOT: Record<Health, string> = { up: "bg-success-ink", partial: "bg-[#d99a1e]", down: "bg-destructive", checking: "bg-muted-foreground/40" };
const WORD: Record<Health, string> = { up: "Live", partial: "Partly paused", down: "Down", checking: "Checking" };
const qie = new Intl.NumberFormat("en", { maximumFractionDigits: 0 });

function Row({ provider, chainId, name, health, detail }: { provider: string; chainId: number; name: string; health: Health; detail: string }) {
  const chain = findChain(chainId);
  return (
    <div className="flex items-center gap-3 rounded-2xl px-2 py-2">
      <span className="relative inline-flex size-8 shrink-0">
        <LogoImage src={provider} symbol={name} size={32} />
        {chain ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={chain.logo} alt="" width={14} height={14} className="absolute -bottom-0.5 -right-0.5 size-3.5 rounded-[4px] border border-card bg-card" />
        ) : null}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium">{name}</span>
        <span className="block truncate text-xs text-muted-foreground">{detail}</span>
      </span>
      <span className={cn("size-2 shrink-0 rounded-full", DOT[health])} aria-label={WORD[health]} />
    </div>
  );
}

/** QIE's two bridge lanes and Relay, live, behind one dot in the card's header (Hashi's status popover). */
export function StatusPopover() {
  const lanes = useQuery({
    queryKey: ["lanes"],
    queryFn: async (): Promise<Lanes> => (await fetch("/api/lanes")).json(),
    refetchInterval: 60_000,
    staleTime: 30_000,
  });
  const d = lanes.data;
  const bsc: Health = !d ? "checking" : d.bsc.paused === null ? "down" : d.bsc.paused ? "partial" : "up";
  const eth: Health = !d ? "checking" : d.eth.inLeftQie === null ? "down" : Number(d.eth.inLeftQie) <= 0 ? "partial" : "up";
  const services = d?.services ? [d.services.relay, d.services.qiedex] : [];
  // The worst state wins: everything up is Live; anything less is Partly paused; both lanes down is Down.
  const overall: Health = !d ? "checking" : bsc === "up" && eth === "up" && services.every(Boolean) ? "up" : bsc === "down" && eth === "down" ? "down" : "partial";
  return (
    <Popover>
      <PopoverTrigger className="flex h-8 items-center gap-2 rounded-full px-3 text-xs text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground" aria-label={`Bridges: ${WORD[overall]}`}>
        <span className={cn("relative size-2 rounded-full", DOT[overall])}>
          {overall === "up" ? <span className="absolute inset-0 animate-ping rounded-full bg-success-ink opacity-40 motion-reduce:hidden" /> : null}
        </span>
        {WORD[overall]}
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[min(21rem,calc(100vw-2rem))] rounded-[22px] p-2">
        <p className="px-2 pb-1 pt-1 font-mono text-[11px] uppercase tracking-wider text-muted-foreground">Checked live</p>
        <Row
          provider="/providers/qie-bridge.webp"
          chainId={56}
          name="QIE Bridge · BNB Chain"
          health={bsc}
          detail={!d ? "Checking…" : d.bsc.paused ? "Paused by QIE" : d.bsc.reserveQie ? `${qie.format(Number(d.bsc.reserveQie))} QIE ready to pay out` : "Not answering"}
        />
        <Row
          provider="/providers/qie-bridge.webp"
          chainId={1}
          name="QIE Bridge · Ethereum"
          health={eth}
          detail={!d ? "Checking…" : d.eth.inLeftQie !== null ? `${qie.format(Number(d.eth.inLeftQie))} QIE left today` : "Not answering"}
        />
        <Row
          provider="/providers/relay.webp"
          chainId={8453}
          name="Relay"
          health={!d?.services ? "checking" : d.services.relay ? "up" : "down"}
          detail={!d?.services ? "Checking…" : d.services.relay ? "Moves coins between chains" : "Not answering: routes through Relay wait"}
        />
        <Row
          provider="/providers/qiedex.png"
          chainId={1990}
          name="QIEDEX"
          health={!d?.services ? "checking" : d.services.qiedex ? "up" : "down"}
          detail={!d?.services ? "Checking…" : d.services.qiedex ? "Swaps on QIE" : "Not answering: swaps on QIE wait"}
        />
        {/* The whole picture (RPCs, fee cover per chain, the watcher) lives on its own page. */}
        <a href="/status" className="mt-1 block rounded-xl px-2 py-2 text-sm font-medium text-muted-foreground hover:bg-secondary hover:text-foreground">
          Full status →
        </a>
      </PopoverContent>
    </Popover>
  );
}
