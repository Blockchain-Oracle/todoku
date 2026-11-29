"use client";

import { ChevronDown } from "lucide-react";
import { formatUnits } from "viem";

import { LogoImage } from "@/components/ui/token-logo";
import { findChain } from "@/engine/chains";
import type { Route } from "@/engine/route";
import { formatAmount } from "@/lib/format";
import { cn } from "@/lib/utils";

const PROVIDER_LOGO: Record<string, string> = { Relay: "/providers/relay.webp", "QIE Bridge": "/providers/qie-bridge.webp" };

export function duration(seconds: number): string {
  if (seconds < 90) return `about ${Math.max(5, Math.round(seconds / 5) * 5)} s`;
  if (seconds < 5_400) return `about ${Math.round(seconds / 60)} min`;
  return `about ${Math.round(seconds / 3_600)} h`;
}

/** A provider's logo with the chain it acts on in the corner (the same badge geometry as tokens). */
function LegLogo({ provider, chainId }: { provider: string; chainId: number }) {
  const chain = findChain(chainId);
  return (
    <span className="relative inline-flex size-7 shrink-0" title={`${provider} · ${chain?.name ?? ""}`}>
      <LogoImage src={PROVIDER_LOGO[provider]} symbol={provider} size={28} />
      {chain ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={chain.logo} alt="" width={12} height={12} className="absolute -bottom-0.5 -right-0.5 size-3.5 rounded-[4px] border border-card bg-card" />
      ) : null}
    </span>
  );
}

export function RouteLegs({ route }: { route: Route }) {
  return (
    <span className="flex items-center gap-1">
      {route.legs.map((leg, i) => (
        <span key={leg.kind} className="flex items-center gap-1">
          {i > 0 ? <span aria-hidden className="text-muted-foreground">→</span> : null}
          <LegLogo provider={leg.provider} chainId={leg.kind === "router" ? leg.fromChainId : leg.fromChainId} />
        </span>
      ))}
    </span>
  );
}

export function RouteMeta({ route }: { route: Route }) {
  const lane = findChain(route.legs[1].fromChainId)?.name;
  return (
    <span className="text-sm text-muted-foreground">
      via {lane} · {duration(route.etaSeconds)} · {route.signatures} signatures
    </span>
  );
}

function Tag({ tag }: { tag: Route["tags"][number] }) {
  return (
    <span className={cn("rounded-full px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider", tag === "best" ? "bg-mint text-success-ink" : "bg-sky text-foreground")}>
      {tag === "best" ? "Best return" : "Fastest"}
    </span>
  );
}

/** The chosen route: legs and tags on top, the details under them (two lines, so a phone never squeezes the words). */
export function RouteSummary({ route, count, open, onToggle, dim }: { route: Route; count: number; open: boolean; onToggle: () => void; dim: boolean }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={open}
      className={cn("flex w-full flex-col gap-1.5 rounded-[18px] px-3 py-2.5 text-left transition-opacity hover:bg-secondary", dim && "animate-pulse opacity-60")}
    >
      <span className="flex w-full items-center gap-2">
        <RouteLegs route={route} />
        <span className="ml-auto flex items-center gap-2">
          {route.tags.map((t) => (
            <Tag key={t} tag={t} />
          ))}
          {count > 1 ? (
            <span className="flex items-center gap-0.5 font-mono text-xs text-muted-foreground">
              {count} routes <ChevronDown aria-hidden className={cn("size-3.5 transition-transform", open && "rotate-180")} />
            </span>
          ) : null}
        </span>
      </span>
      <RouteMeta route={route} />
    </button>
  );
}

export function RouteList({ routes, selectedId, onSelect }: { routes: Route[]; selectedId: string; onSelect: (id: string) => void }) {
  return (
    <ul className="flex flex-col gap-1 px-1 pb-1" role="radiogroup" aria-label="Routes">
      {routes.map((route) => {
        const blocked = route.conditions.find((c) => c.blocks);
        return (
          <li key={route.id}>
            <button
              type="button"
              role="radio"
              aria-checked={route.id === selectedId}
              disabled={Boolean(blocked)}
              onClick={() => onSelect(route.id)}
              className={cn(
                "flex w-full items-center gap-3 rounded-[18px] border px-3 py-2.5 text-left",
                route.id === selectedId ? "border-foreground bg-card" : "border-transparent hover:bg-secondary",
                blocked && "opacity-55",
              )}
            >
              <RouteLegs route={route} />
              <span className="min-w-0 flex-1">
                <span className="block font-mono text-sm">{formatAmount(Number(formatUnits(route.qieOut, 18)))} QIE</span>
                {blocked ? <span className="block text-sm text-muted-foreground">{blocked.copy}</span> : <RouteMeta route={route} />}
              </span>
              {route.tags.map((t) => (
                <Tag key={t} tag={t} />
              ))}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
