"use client";

import { ChevronDown } from "lucide-react";
import { useState } from "react";
import { formatUnits } from "viem";
import { useConnection } from "wagmi";

import { Button } from "@/components/ui/button";
import { ResponsiveSheet } from "@/components/ui/responsive-sheet";
import { TokenLogo } from "@/components/ui/token-logo";
import { COPY } from "@/config/copy";
import { QIE_CHAIN_ID } from "@/config/qie";
import { findChain } from "@/engine/chains";
import type { GasLine } from "@/engine/graph";
import { VM_NAME, vmOf } from "@/engine/vm";
import { LANE_INFO, type Route } from "@/engine/route";
import { QIE_FAMILY, type Token } from "@/engine/tokens";
import { duration, RouteLegs } from "@/features/routes/route-row";
import { useQieName } from "@/features/wallets/use-qie-name";
import { formatAmount, formatUsd, shortAddress } from "@/lib/format";

/** A new quote more than this much worse than the one on screen must be accepted first (Uniswap's 1%, 06 §6). */
const ACCEPT_BELOW = 0.99;

function Amount({ label, value, symbol, logo, chainId, sub }: { label: string; value: string; symbol: string; logo?: string; chainId: number; sub?: string }) {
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

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 py-2 text-sm">
      <span className="shrink-0 text-muted-foreground">{label}</span>
      <span className="min-w-0 text-right">{children}</span>
    </div>
  );
}

export interface ReviewChoice {
  deliver: "qie" | "wqie";
  /** What lands in the chosen symbol (WQIE keeps a little QIE back for gas). */
  amountOut: number;
  recipient: { address: string; name: string | null } | null;
  slippageLabel: string;
  extraSignatures: number;
}

/**
 * The read-back before anything moves (fidelity rule 11). Start re-quotes; a price more than 1% worse waits for
 * "Accept". Once started, the card itself tracks the transfer, so this closes and nothing is lost if it's dismissed.
 */
/** How one chain's network fee is paid, in the read-back's words ("Base · Paid by Todoku", "QIE · $0.0001 · 0.0006 QIE"). */
function gasWords(g: GasLine): string {
  if (g.how === "gasless") return COPY.gasless;
  if (g.how === "relay") return COPY.gasRelay;
  if (g.how === "cover") return COPY.gasCover;
  const native = Number(formatUnits(BigInt(g.need), 18));
  const amount = `${formatAmount(native)} ${g.symbol}`;
  const usd = g.usd !== null ? `${formatUsd(g.usd) || "<$0.01"} · ` : "";
  return g.how === "keeps" ? `${usd}${amount}, kept from your ${g.symbol}` : `${usd}${amount}`;
}

/** What happens if a step can't go through, said for this route's own legs (never "Relay" where Relay isn't used). */
function ifItStops(route: Route, from: Token): string {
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

export function ReviewSheet({
  open,
  onOpenChange,
  route,
  from,
  to,
  amountText,
  choice,
  requote,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  route: Route;
  from: Token;
  to: Token;
  amountText: string;
  choice: ReviewChoice;
  requote: () => Promise<Route | undefined>;
  onConfirm: (route: Route) => void;
}) {
  const { address, connector } = useConnection();
  const name = useQieName(address);
  const [showFees, setShowFees] = useState(false);
  const [pending, setPending] = useState<Route | null>(null);
  const [starting, setStarting] = useState(false);
  const qie = (r: Route) => formatAmount(Number(formatUnits(r.qieOut, r.kind === "plan" ? to.decimals : 18)));
  const feesUsd = route.costs.reduce((s, c) => s + c.usd, 0);
  const plan = route.kind === "plan";
  const symbol = plan ? to.symbol : choice.deliver === "wqie" ? "WQIE" : "QIE";
  const lane = LANE_INFO[route.lane];
  const viaName = findChain(route.viaChainId)?.name ?? lane.name;
  const sourceVm = vmOf(from.chainId);
  const sourceSigs = sourceVm === "evm" ? 0 : route.steps.filter((st) => st.chainId === from.chainId).length || 1;

  async function onStart() {
    setStarting(true);
    try {
      const fresh = await requote();
      if (!fresh) return;
      if (Number(fresh.qieOut) < Number(route.qieOut) * ACCEPT_BELOW) setPending(fresh);
      else onConfirm(fresh);
    } finally {
      setStarting(false);
    }
  }

  return (
    <ResponsiveSheet
      open={open}
      onOpenChange={(next) => {
        if (!next) setPending(null);
        onOpenChange(next);
      }}
      title="Review"
    >
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-3 rounded-[22px] bg-secondary/60 p-4">
          <Amount label="You send" value={amountText} symbol={from.symbol} logo={from.logo} chainId={from.chainId} />
          <Amount
            label={choice.recipient ? "They get" : "You get"}
            value={formatAmount(choice.amountOut)}
            symbol={symbol}
            logo={plan ? to.logo : QIE_FAMILY[0].logo}
            chainId={plan ? to.chainId : QIE_CHAIN_ID}
            sub={plan ? `${to.name} on ${findChain(to.chainId)?.name}` : choice.deliver === "wqie" ? "Wrapped QIE on QIE" : "Native QIE on QIE · pays gas there"}
          />
        </div>
        <div className="divide-y divide-border">
          <Row label="Route">
            <span className="inline-flex items-center gap-2 whitespace-nowrap">
              <RouteLegs route={route} size={20} /> via {viaName} · {duration(route.etaSeconds)}
            </span>
          </Row>
          <Row label="Signatures">
            {/* Two wallets on a Solana, Tron or TON source: that wallet sends, the EVM wallet signs the rest. */}
            {sourceVm !== "evm"
              ? `${sourceSigs} in your ${VM_NAME[sourceVm]} wallet · ${route.signatures + choice.extraSignatures - sourceSigs} in ${connector?.name ?? "your EVM wallet"}`
              : `${route.signatures + choice.extraSignatures} in ${connector?.name ?? "your wallet"}`}
          </Row>
          {route.gas.map((g) => (
            <Row key={g.chainId} label={`Gas on ${findChain(g.chainId)?.name ?? ""}`}>
              <span className={g.how === "gasless" || g.how === "cover" ? "font-medium text-foreground" : undefined}>{gasWords(g)}</span>
            </Row>
          ))}
          <Row label="At least">
            {formatAmount(Number(formatUnits(route.qieOutMin, plan ? to.decimals : 18)))} {plan ? to.symbol : "QIE"} · {choice.slippageLabel} slippage
          </Row>
          <div className="py-2 text-sm">
            <button type="button" className="flex w-full items-center justify-between" onClick={() => setShowFees((v) => !v)} aria-expanded={showFees}>
              <span className="text-muted-foreground">Fees</span>
              <span className="inline-flex items-center gap-1">
                {formatUsd(feesUsd)} <ChevronDown aria-hidden className={`size-4 transition-transform ${showFees ? "rotate-180" : ""}`} />
              </span>
            </button>
            {showFees ? (
              <ul className="mt-2 flex flex-col gap-1 rounded-2xl bg-secondary/60 p-3">
                {route.costs.map((c) => (
                  <li key={c.label} className="flex justify-between gap-3 text-muted-foreground">
                    <span>{c.label}</span>
                    <span className="font-mono">{c.usd === 0 ? "$0" : formatUsd(c.usd)}</span>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
          <Row label="To">
            {choice.recipient ? (choice.recipient.name ?? shortAddress(choice.recipient.address)) : (name ?? (address ? shortAddress(address) : ""))} on {findChain(plan ? to.chainId : QIE_CHAIN_ID)?.name}
          </Row>
          <Row label="If it stops">
            <span className="block max-w-64 text-muted-foreground">{ifItStops(route, from)}</span>
          </Row>
        </div>
        {pending ? (
          <div className="flex items-center justify-between gap-3 rounded-2xl bg-warning p-3 text-sm text-warning-foreground">
            <span>
              The price moved: {qie(pending)} {symbol} instead of {qie(route)}.
            </span>
            <Button size="sm" onClick={() => onConfirm(pending)}>
              Accept
            </Button>
          </div>
        ) : null}
        <Button className="h-14 rounded-[22px] text-base" disabled={starting || Boolean(pending)} onClick={() => void onStart()}>
          {starting ? "Checking the price…" : "Start"}
        </Button>
      </div>
    </ResponsiveSheet>
  );
}
