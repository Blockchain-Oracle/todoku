import { formatUnits } from "viem";

import { TokenLogo } from "@/components/ui/token-logo";
import { COPY } from "@/config/copy";
import { findChain } from "@/engine/chains";
import type { GasLine } from "@/engine/graph";
import type { Route } from "@/engine/route";
import type { Token } from "@/engine/tokens";
import { formatAmount, formatUsd } from "@/lib/format";

/** The review's pieces, with no wallet or data hooks: the site's review sheet and the chat card both draw them. */

export function Amount({ label, value, symbol, logo, chainId, sub }: { label: string; value: string; symbol: string; logo?: string; chainId: number; sub?: string }) {
  const chain = findChain(chainId);
  return (
    <div className="flex items-center justify-between gap-3">
      <div className="min-w-0">
        <div className="text-sm text-muted-foreground">{label}</div>
        <div className="truncate font-display text-3xl font-semibold tracking-[-0.04em]">
          {value} <span className="text-second">{symbol}</span>
        </div>
        <div className="truncate text-sm text-muted-foreground">{sub ?? `on ${chain?.name}`}</div>
      </div>
      <TokenLogo logo={logo} symbol={symbol} chain={chain} size={44} />
    </div>
  );
}

export function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 py-2 text-sm">
      <span className="shrink-0 text-muted-foreground">{label}</span>
      <span className="min-w-0 text-right">{children}</span>
    </div>
  );
}

/** How one chain's network fee is paid, in the read-back's words ("Base · Paid by Todoku", "QIE · $0.0001 · 0.0006 QIE"). */
export function gasWords(g: GasLine): string {
  if (g.how === "gasless") return COPY.gasless;
  if (g.how === "relay") return COPY.gasRelay;
  if (g.how === "cover") return COPY.gasCover;
  const native = Number(formatUnits(BigInt(g.need), 18));
  const amount = `${formatAmount(native)} ${g.symbol}`;
  const usd = g.usd !== null ? `${formatUsd(g.usd) || "<$0.01"} · ` : "";
  return g.how === "keeps" ? `${usd}${amount}, kept from your ${g.symbol}` : `${usd}${amount}`;
}

/** What happens if a step can't go through, said for this route's own legs (never "Relay" where Relay isn't used). */
export function ifItStops(route: Route, from: Token): string {
  const chain = (id: number) => findChain(id)?.name ?? "";
  if (route.kind === "plan" && route.plan?.every((l) => l.kind !== "relay" && l.kind !== "bridge")) return "One transaction on QIE: it happens at this price or not at all.";
  const first = route.kind === "plan" ? route.plan?.[0] : null;
  if (first && first.kind === "bridge") {
    const relayLater = route.plan?.some((l) => l.kind === "relay");
    return relayLater
      ? `QIE's bridge pays out on ${chain(first.action.get.chainId)}. If Relay can't fill the next step, it sends it back there. Nothing moves without your signature.`
      : `QIE's bridge pays out on ${chain(first.action.get.chainId)}, at your own address.`;
  }
  if (route.router === "debridge") return `deBridge's solvers fill it in seconds. If none does, the order can be cancelled and the ${from.symbol} comes back on ${chain(from.chainId)}.`;
  if (route.router === "lifi") return `If LI.FI can't complete it, it refunds on ${chain(from.chainId)}. After that, everything waits in your own wallet.`;
  return `If Relay can't fill, it sends it back on ${chain(from.chainId)}. After that, everything waits in your own wallet.`;
}
