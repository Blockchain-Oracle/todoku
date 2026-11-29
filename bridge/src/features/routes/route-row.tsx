"use client";

import { Clock3, Fuel, PenLine, Sparkles, Zap } from "lucide-react";
import { formatUnits } from "viem";

import { AnimatedBackground } from "@/components/ui/animated-background";
import { BorderBeam } from "@/components/ui/border-beam";
import { Skeleton } from "@/components/ui/skeleton";
import { LogoImage } from "@/components/ui/token-logo";
import { COPY } from "@/config/copy";
import { findChain } from "@/engine/chains";
import type { Leg, Route } from "@/engine/route";
import { formatAmount, formatUsd } from "@/lib/format";
import { cn } from "@/lib/utils";
import { assetUrl } from "@/lib/asset";

const PROVIDER_LOGO: Record<string, string> = {
  Relay: "/providers/relay.webp",
  deBridge: "/providers/debridge.png",
  "LI.FI": "/providers/lifi.png",
  "QIE Bridge": "/providers/qie-bridge.webp",
  QIEDEX: "/providers/qiedex.png",
  WQIE: "/tokens/qie.webp",
};

/** A route that can't take this amount, and the fix when there is one. */
export interface UnavailableRoute {
  id: string;
  label: string;
  legs: Leg[];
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

/** A route's legs as small stacked logos, each with the chain it acts on in the corner. */
export function RouteLegs({ route, size = 24, muted }: { route: { legs: Leg[] }; size?: number; muted?: boolean }) {
  return (
    <span className={cn("flex shrink-0 items-center", muted && "opacity-50 grayscale")}>
      {route.legs.map((leg, i) => {
        const chain = findChain(leg.fromChainId);
        return (
          <span key={`${leg.kind}-${i}`} className={cn("relative inline-flex rounded-full ring-2 ring-card", i > 0 && "-ml-2.5")} style={{ width: size, height: size }} title={`${leg.provider} · ${chain?.name ?? ""}`}>
            <LogoImage src={PROVIDER_LOGO[leg.provider]} symbol={leg.provider} size={size} />
            {chain ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={assetUrl(chain.logo)} alt="" width={14} height={14} className="absolute -bottom-1 -right-1 size-3.5 rounded-[4px] border border-card bg-card" />
            ) : null}
          </span>
        );
      })}
    </span>
  );
}

/** What a route lands, as a number in the target token. */
export function outOf(route: Route): number {
  return Number(formatUnits(route.qieOut, route.kind === "plan" ? route.to.decimals : 18));
}

function routeName(route: Route): string {
  return [...new Set(route.legs.map((l) => l.provider))].join(" → ");
}

/** "No gas" when Relay pays it (gasless USDC), "Gas paid by Todoku" when the fee cover sends it; nothing otherwise. */
function gasChip(route: Route): string | null {
  if (route.gas.some((g) => g.how === "gasless")) return "No gas";
  if (route.gas.some((g) => g.how === "cover")) return COPY.gasCover;
  return null;
}

function Pill({ tone, children }: { tone: "best" | "fast"; children: React.ReactNode }) {
  return (
    <span className={cn("inline-flex h-5 shrink-0 items-center gap-1 rounded-full px-2 text-[11px] font-medium", tone === "best" ? "bg-live text-white" : "bg-foreground text-background")}>
      {tone === "best" ? <Zap aria-hidden className="size-3" /> : <Clock3 aria-hidden className="size-3" />}
      {children}
    </span>
  );
}

export interface RowLook {
  /** What lands, in the symbol the user picked (WQIE keeps a little QIE back for gas). */
  amountOf: (route: Route) => number;
  symbol: string;
  /** Signatures this choice adds (the wrap or send on QIE). */
  extraSignatures: number;
}

/**
 * Every route, always on screen: the provider legs with a chain badge, Best return and Fastest pills,
 * time, fees and signatures, and what you get on the right. The highlight slides to the one you pick; the best route
 * gets two laps of a beam, then rests. Routes that can't take this amount stay listed, dashed, with the fix.
 */
export function RouteList({
  routes,
  unavailable,
  selectedId,
  onSelect,
  look,
  fromSymbol,
  onUseAmount,
  asking,
  askingLabel,
  updating,
}: {
  routes: Route[];
  unavailable: UnavailableRoute[];
  selectedId: string | undefined;
  onSelect: (id: string) => void;
  look: RowLook;
  fromSymbol: string;
  onUseAmount: (amount: string) => void;
  asking: boolean;
  /** Who is being asked, by name ("Asking QIEDEX…"): the loading line names the providers of this pair. */
  askingLabel: string;
  updating: boolean;
}) {
  return (
    <section aria-label="Routes" className="flex flex-col gap-2">
      <div className="flex items-center justify-between px-2">
        <span className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">Routes</span>
        {updating ? <span className="font-mono text-[11px] text-muted-foreground">Updating…</span> : null}
      </div>
      {routes.length ? (
        <div role="radiogroup" aria-label="Routes" className="flex flex-col gap-1">
          <AnimatedBackground
            defaultValue={selectedId}
            onValueChange={(id) => id && onSelect(id)}
            className="rounded-[20px] bg-secondary shadow-[inset_0_0_0_1.5px_var(--foreground)]"
            transition={{ type: "spring", bounce: 0.15, duration: 0.4 }}
          >
            {routes.map((route) => {
              const blocked = route.conditions.find((c) => c.blocks);
              const best = route.tags.includes("best");
              const fees = route.costs.reduce((s, c) => s + c.usd, 0);
              const chip = gasChip(route);
              return (
                <button key={route.id} data-id={route.id} type="button" role="radio" aria-checked={route.id === selectedId} disabled={Boolean(blocked)} className="w-full rounded-[20px] text-left disabled:cursor-not-allowed">
                  <span className={cn("relative flex w-full items-center gap-3 overflow-hidden rounded-[20px] px-3.5 py-3 transition-opacity", updating && "opacity-60", blocked && "opacity-55")}>
                    {best ? <BorderBeam size={90} duration={3.5} colorFrom="#ff5a1f" colorTo="#fdc830" transition={{ repeat: 1 }} /> : null}
                    <RouteLegs route={route} size={30} muted={Boolean(blocked)} />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5">
                        <span className="truncate text-sm font-medium">{routeName(route)}</span>
                        {best ? <Pill tone="best">Best</Pill> : null}
                        {route.tags.includes("fastest") ? <Pill tone="fast">Fastest</Pill> : null}
                      </span>
                      <span className={cn("mt-1 flex items-center gap-2.5 text-xs text-muted-foreground", !blocked && "whitespace-nowrap")}>
                        {blocked ? (
                          <span className="text-pretty">{blocked.copy}</span>
                        ) : (
                          <>
                            <span className="inline-flex items-center gap-1">
                              <Clock3 aria-hidden className="size-3" />
                              {shortDuration(route.etaSeconds)}
                            </span>
                            <span className="inline-flex items-center gap-1">
                              <Fuel aria-hidden className="size-3" />
                              {formatUsd(fees) || "$0"}
                            </span>
                            <span className="inline-flex items-center gap-1">
                              <PenLine aria-hidden className="size-3" />
                              {route.signatures + look.extraSignatures}
                            </span>
                            {chip ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-live/15 px-1.5 py-px font-medium text-foreground">
                                <Sparkles aria-hidden className="size-3" />
                                {chip}
                              </span>
                            ) : null}
                          </>
                        )}
                      </span>
                    </span>
                    <span className="shrink-0 text-right">
                      <span className="block font-mono text-[1.05rem] tabular-nums">{formatAmount(look.amountOf(route))}</span>
                      <span className="block text-xs text-muted-foreground">{look.symbol}</span>
                    </span>
                  </span>
                </button>
              );
            })}
          </AnimatedBackground>
        </div>
      ) : asking ? (
        <div className="flex items-center gap-3 rounded-[20px] border border-border px-3.5 py-3">
          <span className="size-[30px] shrink-0 rounded-full bg-secondary" />
          <span className="flex-1 space-y-1.5">
            <span className="block text-sm text-muted-foreground">{askingLabel}</span>
            <Skeleton className="h-2.5 w-2/3 rounded-full" />
          </span>
          <Skeleton className="h-5 w-16 rounded-lg" />
        </div>
      ) : null}
      {unavailable.map((item) => (
        <div key={item.id} className="flex items-center gap-3 rounded-[20px] border border-dashed border-border px-3.5 py-2.5">
          <RouteLegs route={item} size={24} muted />
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-2 text-sm">
              <span className="truncate font-medium text-muted-foreground">{item.label}</span>
              <span className="inline-flex h-5 shrink-0 items-center rounded-full bg-secondary px-2 text-[11px]">{item.reason === "too-small" ? "Too small" : "Unavailable"}</span>
            </span>
            <span className="block text-pretty text-xs text-muted-foreground">{item.minAmount ? `Needs at least ${item.minAmount} ${fromSymbol}` : item.copy}</span>
          </span>
          {item.minAmount ? (
            <button type="button" onClick={() => onUseAmount(item.minAmount!)} className="h-8 shrink-0 rounded-full bg-card px-3 text-xs font-semibold ring-1 ring-border hover:bg-secondary">
              Use {item.minAmount}
            </button>
          ) : null}
        </div>
      ))}
    </section>
  );
}
