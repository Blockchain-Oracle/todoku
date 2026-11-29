"use client";

import NumberFlow from "@number-flow/react";
import { useAppKit } from "@reown/appkit/react";
import { ChevronDown } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { formatUnits, parseUnits } from "viem";
import { useConnection } from "wagmi";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { TokenLogo } from "@/components/ui/token-logo";
import { COPY } from "@/config/copy";
import { QIE_CHAIN_ID } from "@/config/qie";
import { EVM_SOURCE_CHAINS, findChain } from "@/engine/chains";
import { isNative, QIE_FAMILY, type Token, tokenKey } from "@/engine/tokens";
import { useEvmHoldings } from "@/features/balances/use-holdings";
import { listLocal, type LocalTransfer } from "@/features/flow/local-store";
import { ReviewSheet } from "@/features/flow/review-sheet";
import { TokenPicker } from "@/features/picker/token-picker";
import { RouteList, RouteSummary } from "@/features/routes/route-row";
import { useRoutes } from "@/features/routes/use-routes";
import { usePopularTokens } from "@/features/tokens/use-tokens";
import { useWalletGuard } from "@/features/wallets/use-wallet-guard";
import { useDebounced } from "@/hooks/use-debounced";
import { formatAmount, formatUsd } from "@/lib/format";

const QIE_NATIVE = QIE_FAMILY[0];
const SOURCE_CHAIN_IDS = EVM_SOURCE_CHAINS.map((c) => c.id);
/** Quote 300 ms after the last keystroke (Hashi's timing, context/bridge/05 §3.1). */
const QUOTE_DEBOUNCE_MS = 300;

function parseAmount(value: string, decimals: number): bigint | null {
  if (!/^\d*\.?\d*$/.test(value) || value === "" || value === ".") return null;
  try {
    return parseUnits(value, decimals);
  } catch {
    return null;
  }
}

type ButtonState = { label: string; action?: () => void; disabled?: boolean };

/** The bridge card: what you send (any token you hold) and what lands (native QIE on QIE, gas included). */
export default function CardInner() {
  const { address } = useConnection();
  const { open } = useAppKit();
  const tokens = usePopularTokens();
  const { holdings, loading } = useEvmHoldings(address, tokens.data);
  const guard = useWalletGuard(address);
  const [from, setFrom] = useState<Token | null>(null);
  const [amount, setAmount] = useState("");
  const [picking, setPicking] = useState(false);
  const [showRoutes, setShowRoutes] = useState(false);
  const [chosen, setChosen] = useState<string | null>(null);
  const [reviewing, setReviewing] = useState(false);
  const [unfinished, setUnfinished] = useState<LocalTransfer | null>(null);
  const [resuming, setResuming] = useState<LocalTransfer | null>(null);

  // A transfer this browser started and didn't finish (a reload, a closed modal): offer to continue it (H5).
  useEffect(() => {
    if (!address) return;
    let live = true;
    void listLocal().then((all) => {
      const open = all.find((t) => t.user.toLowerCase() === address.toLowerCase() && t.sourceTx && !["done", "refunded"].includes(t.state));
      if (live) setUnfinished(open ?? null);
    });
    return () => {
      live = false;
    };
  }, [address, reviewing, resuming]);

  const holding = useMemo(() => (from ? holdings.find((h) => tokenKey(h.token) === tokenKey(from)) : undefined), [from, holdings]);
  const raw = from ? parseAmount(amount, from.decimals) : null;
  const settledRaw = useDebounced(raw, QUOTE_DEBOUNCE_MS);
  const fromChain = from ? findChain(from.chainId) : undefined;
  const usdEach = holding && holding.usd !== null && holding.amount > 0 ? holding.usd / holding.amount : null;

  const quote = useRoutes(from && settledRaw ? { fromChainId: from.chainId, fromToken: from.address, amount: settledRaw, user: address } : null);
  const routes = quote.data?.routes ?? [];
  const route = routes.find((r) => r.id === chosen) ?? routes[0];
  const stale = quote.isFetching || settledRaw !== raw;
  const qieOut = route ? Number(formatUnits(route.qieOut, 18)) : 0;

  const button: ButtonState = (() => {
    if (!address) return { label: "Connect wallet", action: () => void open({ view: "Connect", namespace: "eip155" }) };
    if (guard && !guard.ok) return { label: COPY.contractWallet, disabled: true };
    if (!from) return { label: "Pick a token", action: () => setPicking(true) };
    if (!raw || raw === 0n) return { label: "Enter an amount", disabled: true };
    if (!holding) return { label: COPY.insufficient("0", from.symbol, fromChain?.name ?? ""), disabled: true };
    if (raw > holding.raw) return { label: COPY.insufficient(formatAmount(holding.amount), from.symbol, fromChain?.name ?? ""), disabled: true };
    if (!route) {
      if (quote.isFetching || stale) return { label: "Finding routes…", disabled: true };
      if (quote.error) return { label: quote.error.message, disabled: true };
      return { label: quote.data?.notices[0] ?? COPY.noRoute(from.symbol, fromChain?.name ?? ""), disabled: true };
    }
    const blocked = route.conditions.find((c) => c.blocks);
    if (blocked) return { label: blocked.copy, disabled: true };
    if (stale) return { label: "Updating price…", disabled: true };
    return { label: "Review", action: () => setReviewing(true) };
  })();
  const warning = route?.conditions.find((c) => !c.blocks);

  function setMax() {
    if (!holding || !from) return;
    // Natives keep a little back for this chain's network fee (the exact figure comes with the route).
    const keep = isNative(from) ? holding.amount * 0.02 : 0;
    setAmount(String(Number((holding.amount - keep).toFixed(Math.min(from.decimals, 8)))));
  }

  return (
    <div className="w-full max-w-[30rem] rounded-[28px] border border-border bg-card p-2 shadow-[0_1px_0_rgba(0,0,0,0.02)]">
      {unfinished && !resuming ? (
        <button
          type="button"
          onClick={() => setResuming(unfinished)}
          className="mb-1.5 flex w-full items-center gap-3 rounded-[22px] bg-butter px-4 py-3 text-left text-sm text-foreground"
        >
          <span aria-hidden className="size-2 animate-pulse rounded-full bg-live" />
          <span className="flex-1">
            1 transfer in progress · {formatAmount(Number(formatUnits(BigInt(unfinished.fromAmount), unfinished.fromDecimals)))} {unfinished.fromSymbol}
          </span>
          <span className="font-semibold">Continue</span>
        </button>
      ) : null}
      <section className="rounded-[22px] bg-secondary/60 p-4" aria-label="You send">
        <div className="flex items-center justify-between text-sm text-muted-foreground">
          <span>You send</span>
          {holding ? (
            <button type="button" onClick={setMax} className="font-mono text-xs hover:text-foreground">
              Balance {formatAmount(holding.amount)} · Max
            </button>
          ) : null}
        </div>
        <div className="mt-2 flex items-center gap-3">
          <input
            inputMode="decimal"
            size={1}
            autoComplete="off"
            placeholder="0"
            aria-label="Amount to send"
            value={amount}
            onChange={(e) => setAmount(e.target.value.replace(",", "."))}
            className="min-w-0 flex-1 bg-transparent font-display text-4xl font-semibold tracking-[-0.04em] outline-none placeholder:text-second"
          />
          <button
            type="button"
            onClick={() => setPicking(true)}
            className="inline-flex h-12 shrink-0 items-center gap-2 rounded-full border border-border bg-card pl-1.5 pr-3 font-semibold hover:bg-secondary"
          >
            {from ? (
              <>
                <TokenLogo logo={from.logo} symbol={from.symbol} chain={fromChain} size={36} />
                {from.symbol}
              </>
            ) : (
              <span className="pl-2.5">Pick token</span>
            )}
            <ChevronDown aria-hidden className="size-4 text-muted-foreground" />
          </button>
        </div>
        <p className="mt-1 h-5 text-sm text-muted-foreground">
          {raw && usdEach !== null && from ? formatUsd(Number(amount) * usdEach) : from ? `on ${fromChain?.name}` : ""}
        </p>
      </section>
      <section className="mt-1.5 rounded-[22px] bg-secondary/60 p-4" aria-label="You get">
        <div className="text-sm text-muted-foreground">You get</div>
        <div className="mt-2 flex items-center gap-3">
          <span className={`min-w-0 flex-1 font-display text-4xl font-semibold tracking-[-0.04em] transition-opacity ${route ? "" : "text-second"} ${route && stale ? "opacity-50" : ""}`}>
            {quote.isPending && settledRaw ? (
              <Skeleton className="h-10 w-32 rounded-xl" />
            ) : (
              <NumberFlow value={qieOut} format={{ maximumFractionDigits: qieOut < 1 ? 4 : 2 }} />
            )}
          </span>
          <span className="inline-flex h-12 shrink-0 items-center gap-2 rounded-full border border-border bg-card pl-1.5 pr-4 font-semibold">
            <TokenLogo logo={QIE_NATIVE.logo} symbol="QIE" chain={findChain(QIE_CHAIN_ID)} size={36} />
            QIE
          </span>
        </div>
        <p className="mt-1 h-5 text-sm text-muted-foreground">{route?.usdOut ? `${formatUsd(route.usdOut)} · native QIE, gas included` : "Native QIE on QIE. Gas included."}</p>
      </section>
      {route ? (
        <div className="mt-1.5 rounded-[22px] bg-secondary/60 p-1">
          <RouteSummary route={route} count={routes.length} open={showRoutes} onToggle={() => setShowRoutes((v) => !v)} dim={stale} />
          {showRoutes ? <RouteList routes={routes} selectedId={route.id} onSelect={(id) => { setChosen(id); setShowRoutes(false); }} /> : null}
          {warning ? <p className="px-3 pb-2 text-sm text-warning-foreground">{warning.copy}</p> : null}
        </div>
      ) : null}
      <Button className="mt-2 h-14 w-full rounded-[22px] text-base" disabled={button.disabled} onClick={button.action}>
        {button.label}
      </Button>
      {loading ? <p className="px-2 pt-2 text-center font-mono text-xs text-muted-foreground">Reading your balances…</p> : null}
      {resuming ? (
        <ReviewSheet
          open
          onOpenChange={(next) => {
            if (!next) setResuming(null);
          }}
          amountText=""
          rawAmount={0n}
          requote={async () => undefined}
          resumeLocal={resuming}
        />
      ) : null}
      {route && from && raw ? (
        <ReviewSheet
          open={reviewing}
          onOpenChange={setReviewing}
          route={route}
          from={from}
          amountText={amount}
          rawAmount={raw}
          requote={async () => {
            const { data } = await quote.refetch();
            return data?.routes.find((r) => r.id === route.id) ?? data?.routes[0];
          }}
        />
      ) : null}
      <TokenPicker
        open={picking}
        onOpenChange={setPicking}
        title="You send"
        chainIds={SOURCE_CHAIN_IDS}
        tokens={tokens.data ?? []}
        holdings={holdings.filter((h) => h.token.chainId !== QIE_CHAIN_ID)}
        onSelect={(t) => {
          setFrom(t);
          setChosen(null);
        }}
      />
    </div>
  );
}
