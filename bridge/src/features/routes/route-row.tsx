"use client";

import { ChevronDown, Clock3, PenLine, Zap } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { formatUnits } from "viem";

import { LogoImage } from "@/components/ui/token-logo";
import { findChain } from "@/engine/chains";
import { LANE_INFO, type Route } from "@/engine/route";
import type { LaneId } from "@/engine/routers/types";
import { formatAmount, formatUsd } from "@/lib/format";
import { cn } from "@/lib/utils";

const PROVIDER_LOGO: Record<string, string> = { Relay: "/providers/relay.webp", "QIE Bridge": "/providers/qie-bridge.webp" };

/** A lane the server couldn't route this amount through, and the fix when there is one. */
export interface UnavailableRoute {
  lane: LaneId;
  reason: "too-small" | "no-route";
  copy: string;
  minAmount: string | null;
}

/** "about 20 s" in sentences; "20 s" on chips. */
export function duration(seconds: number): string {
  return `about ${shortDuration(seconds)}`;
}
export function shortDuration(seconds: number): string {
  if (seconds < 90) return `${Math.max(5, Math.round(seconds / 5) * 5)} s`;
  if (seconds < 5_400) return `${Math.round(seconds / 60)} min`;
  return `${Math.round(seconds / 3_600)} h`;
}

/** The route's legs as small stacked logos, each with the chain it acts on in the corner. */
export function RouteLegs({ route, size = 24, muted }: { route: Pick<Route, "legs">; size?: number; muted?: boolean }) {
  return (
    <span className={cn("flex shrink-0 items-center", muted && "opacity-50 grayscale")}>
      {route.legs.map((leg, i) => {
        const chain = findChain(leg.fromChainId);
        return (
          <span key={leg.kind} className={cn("relative inline-flex rounded-full ring-2 ring-card", i > 0 && "-ml-2")} style={{ width: size, height: size }} title={`${leg.provider} · ${chain?.name ?? ""}`}>
            <LogoImage src={PROVIDER_LOGO[leg.provider]} symbol={leg.provider} size={size} />
            {chain ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={chain.logo} alt="" width={12} height={12} className="absolute -bottom-1 -right-1 size-3 rounded-[4px] border border-card bg-card" />
            ) : null}
          </span>
        );
      })}
    </span>
  );
}

function Chip({ icon: Icon, children, label }: { icon: typeof Clock3; children: React.ReactNode; label: string }) {
  return (
    <span className="inline-flex h-6 items-center gap-1 whitespace-nowrap rounded-full bg-secondary px-2 font-mono text-[11px] text-muted-foreground" aria-label={label}>
      <Icon aria-hidden className="size-3" />
      {children}
    </span>
  );
}

function Tag({ tag }: { tag: Route["tags"][number] }) {
  return (
    <span className={cn("inline-flex h-5 items-center gap-1 whitespace-nowrap rounded-full px-2 font-mono text-[10px] uppercase tracking-wider", tag === "best" ? "bg-mint text-success-ink" : "bg-sky text-foreground")}>
      {tag === "best" ? <Zap aria-hidden className="size-2.5" /> : <Clock3 aria-hidden className="size-2.5" />}
      {tag === "best" ? "Best" : "Fastest"}
    </span>
  );
}

export interface RowLook {
  /** What lands, for this route, in the symbol the user picked (native QIE, or WQIE after the wrap). */
  amountOf: (route: Route) => number;
  symbol: string;
  /** Signatures this choice adds after the release (wrap, send). */
  extraSignatures: number;
}

/** One route: what you get (big, left) with its USD; time, signatures and tag on the right. One line each, never wraps. */
function RouteBody({ route, look, dim }: { route: Route; look: RowLook; dim?: boolean }) {
  const blocked = route.conditions.find((c) => c.blocks);
  const lane = LANE_INFO[route.lane].name;
  return (
    <>
      <RouteLegs route={route} muted={Boolean(blocked)} />
      <span className={cn("min-w-0 flex-1 transition-opacity", dim && "opacity-50")}>
        <span className="block truncate font-display text-lg font-semibold tracking-[-0.03em] tabular-nums">
          {formatAmount(look.amountOf(route))} <span className="text-muted-foreground">{look.symbol}</span>
        </span>
        <span className="block truncate text-xs text-muted-foreground">{blocked ? blocked.copy : `${route.usdOut !== null ? `${formatUsd(route.usdOut)} · ` : ""}via ${lane}`}</span>
      </span>
      <span className="flex shrink-0 flex-col items-end gap-1">
        <span className="flex h-5 gap-1">{route.tags.map((t) => <Tag key={t} tag={t} />)}</span>
        <span className="flex gap-1">
          <Chip icon={Clock3} label={`Takes ${duration(route.etaSeconds)}`}>
            {shortDuration(route.etaSeconds)}
          </Chip>
          <Chip icon={PenLine} label={`${route.signatures + look.extraSignatures} signatures`}>
            {route.signatures + look.extraSignatures}
          </Chip>
        </span>
      </span>
    </>
  );
}

function UnavailableRow({ item, symbol, onUse }: { item: UnavailableRoute; symbol: string; onUse: (amount: string) => void }) {
  const lane = LANE_INFO[item.lane];
  return (
    <li className="flex items-center gap-3 rounded-[18px] border border-dashed border-border px-3 py-2.5">
      <RouteLegs route={{ legs: [{ kind: "router", provider: "Relay", fromChainId: lane.chainId, toChainId: lane.chainId }, { kind: "lane-burn", provider: "QIE Bridge", fromChainId: lane.chainId, toChainId: 1990 }] }} muted />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm text-muted-foreground">via {lane.name}</span>
        <span className="block truncate text-xs text-muted-foreground">{item.minAmount ? `Needs at least ${item.minAmount} ${symbol}` : item.copy}</span>
      </span>
      {item.minAmount ? (
        <button type="button" onClick={() => onUse(item.minAmount!)} className="h-8 shrink-0 rounded-full border border-border px-3 text-xs font-semibold hover:bg-secondary">
          Use {item.minAmount}
        </button>
      ) : null}
    </li>
  );
}

/**
 * The route block under the card: the chosen route; "N routes" opens the rest as a radio list (Uniswap/Hashi), with
 * lanes that can't take this amount as dashed rows and their fix.
 */
export function RoutePanel({
  routes,
  unavailable,
  selectedId,
  onSelect,
  open,
  onToggle,
  dim,
  look,
  fromSymbol,
  onUseAmount,
}: {
  routes: Route[];
  unavailable: UnavailableRoute[];
  selectedId: string;
  onSelect: (id: string) => void;
  open: boolean;
  onToggle: () => void;
  dim: boolean;
  look: RowLook;
  fromSymbol: string;
  onUseAmount: (amount: string) => void;
}) {
  const selected = routes.find((r) => r.id === selectedId) ?? routes[0];
  const others = routes.length + unavailable.length;
  return (
    <div className="mt-1.5 rounded-[22px] bg-secondary/60 p-1">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        disabled={others < 2}
        className="flex w-full items-center justify-between px-3 pb-1 pt-2 text-xs text-muted-foreground enabled:hover:text-foreground"
      >
        <span>Route</span>
        {others > 1 ? (
          <span className="inline-flex items-center gap-1 font-mono">
            {routes.length} {routes.length === 1 ? "route" : "routes"}
            {unavailable.length ? ` · ${unavailable.length} too small` : ""}
            <ChevronDown aria-hidden className={cn("size-3.5 transition-transform", open && "rotate-180")} />
          </span>
        ) : null}
      </button>
      {!open && selected ? (
        <div className="flex items-center gap-3 rounded-[18px] px-3 py-2.5">
          <RouteBody route={selected} look={look} dim={dim} />
        </div>
      ) : null}
      <AnimatePresence initial={false}>
        {open ? (
          <motion.ul
            key="list"
            role="radiogroup"
            aria-label="Routes"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2, ease: [0.2, 0, 0, 1] }}
            className="flex flex-col gap-1 overflow-hidden"
          >
            {routes.map((route) => {
              const blocked = Boolean(route.conditions.find((c) => c.blocks));
              const checked = route.id === selected?.id;
              return (
                <li key={route.id}>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={checked}
                    disabled={blocked}
                    onClick={() => onSelect(route.id)}
                    className={cn(
                      "flex w-full items-center gap-3 rounded-[18px] border px-3 py-2.5 text-left transition-colors",
                      checked ? "border-foreground/80 bg-card" : "border-transparent enabled:hover:bg-card/70",
                    )}
                  >
                    <RouteBody route={route} look={look} dim={dim} />
                  </button>
                </li>
              );
            })}
            {unavailable.map((item) => (
              <UnavailableRow key={item.lane} item={item} symbol={fromSymbol} onUse={onUseAmount} />
            ))}
          </motion.ul>
        ) : null}
      </AnimatePresence>
    </div>
  );
}

/** Native QIE the route lands (18 decimals → number). */
export function qieOf(route: Route): number {
  return Number(formatUnits(route.qieOut, 18));
}
