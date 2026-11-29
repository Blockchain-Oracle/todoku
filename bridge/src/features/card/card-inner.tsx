"use client";

import NumberFlow from "@number-flow/react";
import { useAppKit } from "@reown/appkit/react";
import { Check, ChevronDown, TriangleAlert } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { formatUnits, parseUnits } from "viem";
import { useConnection } from "wagmi";

import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { TokenLogo } from "@/components/ui/token-logo";
import { COPY } from "@/config/copy";
import { QIE_CHAIN_ID } from "@/config/qie";
import { EVM_SOURCE_CHAINS, findChain } from "@/engine/chains";
import type { Route } from "@/engine/route";
import { isNative, QIE_FAMILY, type Token, tokenKey } from "@/engine/tokens";
import { useActivity } from "@/features/activity/use-activity";
import { useEvmHoldings } from "@/features/balances/use-holdings";
import { api, type ServerTransfer } from "@/features/flow/api";
import { getLocal, localFromServer } from "@/features/flow/local-store";
import { ReviewSheet } from "@/features/flow/review-sheet";
import { TrackerPanel } from "@/features/flow/tracker-panel";
import { QIE_GAS_RESERVE, useRunner } from "@/features/flow/use-runner";
import { TokenPicker } from "@/features/picker/token-picker";
import { qieOf, RoutePanel, type RowLook } from "@/features/routes/route-row";
import { useRoutes } from "@/features/routes/use-routes";
import { SettingsPopover } from "@/features/settings/settings-popover";
import { SLIPPAGE_OPTIONS, useBridgeSettings } from "@/features/settings/use-settings";
import { usePopularTokens } from "@/features/tokens/use-tokens";
import { useWalletGuard } from "@/features/wallets/use-wallet-guard";
import { useDebounced } from "@/hooks/use-debounced";
import { formatAmount, formatUsd, shortAddress } from "@/lib/format";
import { cn } from "@/lib/utils";

const QIE_NATIVE = QIE_FAMILY[0];
const SOURCE_CHAIN_IDS = EVM_SOURCE_CHAINS.map((c) => c.id);
/** Quote 300 ms after the last keystroke (Hashi's timing, context/bridge/05 §3.1). */
const QUOTE_DEBOUNCE_MS = 300;
const RESERVE = Number(formatUnits(QIE_GAS_RESERVE, 18));

const DELIVER = {
  qie: { symbol: "QIE", line: "Native QIE on QIE. Gas included." },
  wqie: { symbol: "WQIE", line: "Wrapped QIE on QIE · one more signature" },
} as const;

function parseAmount(value: string, decimals: number): bigint | null {
  if (!/^\d*\.?\d*$/.test(value) || value === "" || value === ".") return null;
  try {
    return parseUnits(value, decimals);
  } catch {
    return null;
  }
}

/** The button stays short; the full reason goes on the line under the card (never cut off). */
type ButtonState = { label: string; action?: () => void; disabled?: boolean; note?: { tone: "info" | "warn" | "error"; text: string } };

function CardShell({ children }: { children: React.ReactNode }) {
  return <div className="w-full rounded-[28px] border border-border bg-card p-2 shadow-[0_1px_0_rgba(0,0,0,0.02),0_24px_48px_-32px_rgba(22,22,23,0.18)]">{children}</div>;
}

/** The bridge card: what you send (any token you hold) and what lands (native QIE on QIE, gas included). */
export default function CardInner() {
  const { address } = useConnection();
  const { open } = useAppKit();
  const tokens = usePopularTokens();
  const { holdings, loading } = useEvmHoldings(address, tokens.data);
  const guard = useWalletGuard(address);
  const settings = useBridgeSettings(address);
  const runner = useRunner();
  const activity = useActivity(address);
  const [from, setFrom] = useState<Token | null>(null);
  const [amount, setAmount] = useState("");
  const [maxSet, setMaxSet] = useState(false);
  const [deliver, setDeliver] = useState<"qie" | "wqie">("qie");
  const [picking, setPicking] = useState(false);
  const [showRoutes, setShowRoutes] = useState(false);
  const [chosen, setChosen] = useState<string | null>(null);
  const [reviewing, setReviewing] = useState(false);

  /** Reopen a transfer here (from the banner, Activity or /t/<id>): this browser's copy if it has one, else the server's. */
  const resumeTransfer = useCallback(
    async (t: ServerTransfer) => {
      const local = await getLocal(t.id);
      runner.resume({ ...localFromServer(t), ...(local ?? {}), deliver: t.deliver, recipient: t.recipient, sourceTx: t.tx.source ?? local?.sourceTx });
    },
    [runner],
  );

  // /?t=<id> (from Activity or a tracker page): continue that transfer in the card.
  useEffect(() => {
    if (!address || runner.phase !== "idle") return;
    const id = new URLSearchParams(window.location.search).get("t");
    if (!id) return;
    window.history.replaceState(null, "", "/");
    void api
      .get(id)
      .then((t) => (t.user.toLowerCase() === address.toLowerCase() ? resumeTransfer(t) : undefined))
      .catch(() => undefined);
  }, [address, runner.phase, resumeTransfer]);

  const holding = useMemo(() => (from ? holdings.find((h) => tokenKey(h.token) === tokenKey(from)) : undefined), [from, holdings]);
  const raw = from ? parseAmount(amount, from.decimals) : null;
  const settledRaw = useDebounced(raw, QUOTE_DEBOUNCE_MS);
  const fromChain = from ? findChain(from.chainId) : undefined;
  const usdEach = holding && holding.usd !== null && holding.amount > 0 ? holding.usd / holding.amount : null;

  const quote = useRoutes(from && settledRaw ? { fromChainId: from.chainId, fromToken: from.address, amount: settledRaw, user: address, slippageBps: settings.slippageBps } : null);
  const routes = useMemo(() => quote.data?.routes ?? [], [quote.data]);
  const unavailable = quote.data?.unavailable ?? [];
  const route = routes.find((r) => r.id === chosen) ?? routes[0];
  const stale = quote.isFetching || settledRaw !== raw;

  const recipient = settings.recipient.status === "ok" ? { address: settings.recipient.address, name: settings.recipient.name } : null;
  const extraSignatures = (deliver === "wqie" ? 1 : 0) + (recipient ? 1 : 0);
  const look: RowLook = { symbol: DELIVER[deliver].symbol, extraSignatures, amountOf: (r) => (deliver === "wqie" ? Math.max(0, qieOf(r) - RESERVE) : qieOf(r)) };
  const out = route ? look.amountOf(route) : 0;
  const minimum = unavailable
    .map((u) => u.minAmount)
    .filter((m): m is string => Boolean(m))
    .sort((a, b) => Number(a) - Number(b))[0];

  function applyAmount(value: string) {
    setAmount(value);
    setMaxSet(false);
  }

  const button: ButtonState = (() => {
    if (!address) {
      // Prices show before connecting, so a too-small amount says so here too.
      const note = from && raw && !route && minimum && !stale ? { tone: "info" as const, text: COPY.belowMin(minimum, from.symbol) } : undefined;
      return { label: "Connect wallet", action: () => void open({ view: "Connect", namespace: "eip155" }), note };
    }
    if (guard && !guard.ok) return { label: "This wallet can't receive QIE", disabled: true, note: { tone: "error", text: COPY.contractWallet } };
    if (!from) return { label: "Pick a token", action: () => setPicking(true) };
    if (!raw || raw === 0n) return { label: "Enter an amount", disabled: true };
    const chainName = fromChain?.name ?? "";
    if (!holding || raw > holding.raw) return { label: `Not enough ${from.symbol}`, disabled: true, note: { tone: "info", text: COPY.insufficient(holding ? formatAmount(holding.amount) : "0", from.symbol, chainName) } };
    if (settings.recipient.status === "checking") return { label: "Checking the name…", disabled: true };
    if (settings.recipient.status === "bad") return { label: "Check the recipient", disabled: true, note: { tone: "error", text: settings.recipient.reason } };
    if (!route) {
      if (quote.isFetching || stale) return { label: "Finding routes…", disabled: true };
      if (quote.error) return { label: "Routes unavailable", disabled: true, note: { tone: "error", text: quote.error.message } };
      if (minimum) {
        const usd = usdEach !== null ? ` (about ${formatUsd(Number(minimum) * usdEach)})` : "";
        return { label: `Use ${minimum} ${from.symbol}`, action: () => applyAmount(minimum), note: { tone: "info", text: `${COPY.belowMin(minimum, from.symbol)}${usd}. Relay's fees and the gas for your release come out of it.` } };
      }
      return { label: "No route right now", disabled: true, note: { tone: "info", text: quote.data?.notices[0] ?? COPY.noRoute(from.symbol, chainName) } };
    }
    const blocked = route.conditions.find((c) => c.blocks);
    if (blocked) return { label: "This route is closed", disabled: true, note: { tone: "error", text: blocked.copy } };
    if (stale) return { label: "Updating price…", disabled: true };
    const warning = route.conditions.find((c) => !c.blocks);
    return { label: "Review", action: () => setReviewing(true), note: warning ? { tone: "warn", text: warning.copy } : undefined };
  })();

  function setMax() {
    if (!holding || !from) return;
    // Natives keep a little back for this chain's network fee (the exact figure comes with the route).
    const keep = isNative(from) ? holding.amount * 0.02 : 0;
    setAmount(String(Number((holding.amount - keep).toFixed(Math.min(from.decimals, 8)))));
    setMaxSet(true);
  }

  function startNew() {
    runner.reset();
    setAmount("");
    setMaxSet(false);
    setChosen(null);
    void activity.refetch();
  }

  // Once a transfer starts, the card is its tracker until you start a new one.
  if (runner.phase !== "idle") {
    return (
      <CardShell>
        <TrackerPanel runner={runner} onNew={startNew} />
      </CardShell>
    );
  }

  const waiting = activity.open[0];
  const slippageLabel = SLIPPAGE_OPTIONS.find((o) => o.value === settings.slippage)?.label ?? "Auto";

  return (
    <div className="flex w-full flex-col gap-2">
      <CardShell>
        <div className="flex items-center justify-between px-3 pb-1 pt-0.5">
          <span className="text-sm font-medium">Bridge to QIE</span>
          <SettingsPopover settings={settings} />
        </div>
        {waiting ? (
          <button
            type="button"
            onClick={() => void resumeTransfer(waiting)}
            className="mb-1.5 flex w-full items-center gap-3 rounded-[22px] bg-butter px-4 py-3 text-left text-sm text-foreground transition-transform active:scale-[0.99]"
          >
            <span aria-hidden className="size-2 animate-pulse rounded-full bg-live" />
            <span className="min-w-0 flex-1 truncate">
              {activity.open.length} in progress · {formatAmount(Number(formatUnits(BigInt(waiting.from.amount), waiting.from.decimals)))} {waiting.from.symbol} → QIE
            </span>
            <span className="shrink-0 font-semibold">Continue</span>
          </button>
        ) : null}
        <section className="rounded-[22px] bg-secondary/60 p-4" aria-label="You send">
          <div className="flex items-center justify-between text-sm text-muted-foreground">
            <span>You send</span>
            {holding ? (
              <span className="flex items-center gap-1.5 font-mono text-xs">
                {formatAmount(holding.amount)} {from?.symbol}
                <button type="button" onClick={setMax} className={cn("rounded-full px-2 py-0.5 font-semibold uppercase tracking-wider", maxSet ? "bg-foreground text-background" : "bg-card text-foreground hover:bg-border")}>
                  Max
                </button>
              </span>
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
              onChange={(e) => applyAmount(e.target.value.replace(",", "."))}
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
          <p className="mt-1 h-5 truncate text-sm text-muted-foreground">
            {raw && usdEach !== null ? `${formatUsd(Number(amount) * usdEach)} · ` : ""}
            {from ? `on ${fromChain?.name}` : ""}
          </p>
        </section>
        <section className="mt-1.5 rounded-[22px] bg-secondary/60 p-4" aria-label={recipient ? "They get" : "You get"}>
          <div className="flex items-center justify-between text-sm text-muted-foreground">
            <span>{recipient ? "They get" : "You get"}</span>
            {recipient ? <span className="truncate font-mono text-xs">to {recipient.name ?? shortAddress(recipient.address)}</span> : null}
          </div>
          <div className="mt-2 flex items-center gap-3">
            <span className={cn("min-w-0 flex-1 font-display text-4xl font-semibold tracking-[-0.04em] transition-opacity", !route && "text-second", route && stale && "opacity-50")}>
              {quote.isPending && settledRaw ? <Skeleton className="h-10 w-32 rounded-xl" /> : <NumberFlow value={out} format={{ maximumFractionDigits: out < 1 ? 4 : 2 }} />}
            </span>
            <DropdownMenu>
              <DropdownMenuTrigger className="inline-flex h-12 shrink-0 items-center gap-2 rounded-full border border-border bg-card pl-1.5 pr-3 font-semibold hover:bg-secondary">
                <TokenLogo logo={QIE_NATIVE.logo} symbol={DELIVER[deliver].symbol} chain={findChain(QIE_CHAIN_ID)} size={36} />
                {DELIVER[deliver].symbol}
                <ChevronDown aria-hidden className="size-4 text-muted-foreground" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-64 rounded-2xl p-1.5">
                {(["qie", "wqie"] as const).map((d) => (
                  <DropdownMenuItem key={d} onSelect={() => setDeliver(d)} className="flex items-center gap-3 rounded-xl p-2.5">
                    <TokenLogo logo={QIE_NATIVE.logo} symbol={DELIVER[d].symbol} chain={findChain(QIE_CHAIN_ID)} size={32} />
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold">{DELIVER[d].symbol}</span>
                      <span className="block text-xs text-muted-foreground">{d === "qie" ? "Native, pays gas on QIE" : "Wrapped (ERC-20) on QIE"}</span>
                    </span>
                    {deliver === d ? <Check aria-hidden className="size-4" /> : null}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
          <p className="mt-1 h-5 truncate text-sm text-muted-foreground">{route?.usdOut ? `${formatUsd(route.usdOut)} · ${DELIVER[deliver].line}` : DELIVER[deliver].line}</p>
        </section>
        {route || unavailable.length ? (
          route ? (
            <RoutePanel
              routes={routes}
              unavailable={unavailable}
              selectedId={route.id}
              onSelect={(id) => {
                setChosen(id);
                setShowRoutes(false);
              }}
              open={showRoutes}
              onToggle={() => setShowRoutes((v) => !v)}
              dim={stale}
              look={look}
              fromSymbol={from?.symbol ?? ""}
              onUseAmount={applyAmount}
            />
          ) : null
        ) : null}
        <Button className="mt-2 h-14 w-full rounded-[22px] text-base" disabled={button.disabled} onClick={button.action}>
          <span className="truncate">{button.label}</span>
        </Button>
      </CardShell>
      {button.note ? (
        <p
          role={button.note.tone === "error" ? "alert" : "status"}
          className={cn(
            "flex items-start gap-2 rounded-[18px] px-4 py-3 text-sm",
            button.note.tone === "error" ? "bg-danger-surface text-destructive" : button.note.tone === "warn" ? "bg-warning text-warning-foreground" : "bg-card text-muted-foreground",
          )}
        >
          {button.note.tone !== "info" ? <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" /> : null}
          {button.note.text}
        </p>
      ) : loading && address ? (
        <p className="text-center font-mono text-xs text-muted-foreground">Reading your balances…</p>
      ) : null}
      {route && from && raw ? (
        <ReviewSheet
          open={reviewing}
          onOpenChange={setReviewing}
          route={route}
          from={from}
          amountText={amount}
          choice={{ deliver, amountOut: out, recipient, slippageLabel, extraSignatures }}
          requote={async () => {
            const { data } = await quote.refetch();
            return data?.routes.find((r) => r.id === route.id) ?? data?.routes[0];
          }}
          onConfirm={(fresh: Route) => {
            setReviewing(false);
            runner.start(fresh, from, amount, raw, { deliver, recipient: recipient?.address ?? null, recipientName: recipient?.name ?? null });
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
          // Max was this token's balance: it means nothing for the next one.
          if (maxSet) applyAmount("");
        }}
      />
    </div>
  );
}
