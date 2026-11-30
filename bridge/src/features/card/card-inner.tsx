"use client";

import NumberFlow from "@number-flow/react";
import { useAppKit, useAppKitEvents, useAppKitState } from "@reown/appkit/react";
import { ArrowUpDown, ArrowDownUp, Info, TriangleAlert, Wallet } from "lucide-react";
import { motion } from "motion/react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { formatUnits, parseUnits } from "viem";
import { useConnection } from "wagmi";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { TokenLogo } from "@/components/ui/token-logo";
import { COPY } from "@/config/copy";
import { QIE_CHAIN_ID } from "@/config/qie";
import { EVM_SOURCE_CHAINS, findChain } from "@/engine/chains";
import { directionOf, FAR, isLanePair, laneWqieOf, planFor, QIE_SIDE } from "@/engine/pairs";
import type { Route } from "@/engine/route";
import { isNative, type Token, tokenKey } from "@/engine/tokens";
import { useActivity } from "@/features/activity/use-activity";
import { useEvmHoldings } from "@/features/balances/use-holdings";
import { useTokenPrice } from "@/features/balances/use-token-price";
import { api, type ServerTransfer } from "@/features/flow/api";
import { getLocal, localFromServer } from "@/features/flow/local-store";
import { DepositSheet } from "@/features/deposit/deposit-sheet";
import { ExchangeSheet } from "@/features/deposit/exchange-sheet";
import { ReviewSheet } from "@/features/flow/review-sheet";
import { TrackerPanel } from "@/features/flow/tracker-panel";
import { QIE_GAS_RESERVE, useRunner } from "@/features/flow/use-runner";
import { TokenPicker } from "@/features/picker/token-picker";
import { outOf, RouteList, type RowLook } from "@/features/routes/route-row";
import { useRoutes } from "@/features/routes/use-routes";
import { SettingsPopover } from "@/features/settings/settings-popover";
import { SLIPPAGE_OPTIONS, useBridgeSettings } from "@/features/settings/use-settings";
import { StatusPopover } from "@/features/status/status-popover";
import { usePopularTokens, useTokenSearch } from "@/features/tokens/use-tokens";
import { useVmHoldings } from "@/features/balances/use-vm-holdings";
import { NON_EVM_TOKENS } from "@/engine/non-evm-tokens";
import { isVmAddress, SOLANA_CHAIN_ID, TON_CHAIN_ID, TRON_CHAIN_ID, vmOf } from "@/engine/vm";
import { useConnectVm, useVmAccounts } from "@/features/wallets/use-vm-accounts";
import { useWalletGuard } from "@/features/wallets/use-wallet-guard";

import { TokenButton } from "./token-button";

import { adjustPick, type Notice } from "./adjust";
import { type Act, ladder } from "./ladder";
import { useDebounced } from "@/hooks/use-debounced";
import { formatAmount, formatUsd, shortAddress } from "@/lib/format";
import { unlockSound } from "@/lib/feedback";
import { cn } from "@/lib/utils";

/** Quote 300 ms after the last keystroke. */
const QUOTE_DEBOUNCE_MS = 300;
const RESERVE = Number(formatUnits(QIE_GAS_RESERVE, 18));
const PICKER_CHAINS = [QIE_CHAIN_ID, ...EVM_SOURCE_CHAINS.map((c) => c.id), SOLANA_CHAIN_ID, TRON_CHAIN_ID, TON_CHAIN_ID];
/** What Max keeps back on a Solana, Tron or TON coin for that chain's fee (TRX pays energy for a contract call). */
const NON_EVM_KEEP: Record<number, number> = { [SOLANA_CHAIN_ID]: 0.005, [TRON_CHAIN_ID]: 20, [TON_CHAIN_ID]: 0.1 };
const QIE_NATIVE = QIE_SIDE[0];

/** A token amount as typed text: no exponent, at most 8 decimals (and never more than the token has). */
function tokenText(value: number, decimals: number): string {
  if (!Number.isFinite(value) || value <= 0) return "";
  return value.toFixed(Math.min(decimals, 8)).replace(/\.?0+$/, "");
}

/**
 * A balance (or part of one) as typed text, from its exact units: cut down to at most 8 decimals, never rounded up.
 * Max and "Use it" fill the field from this, so the amount can't come out a hair above what the wallet holds (toFixed
 * rounds 2.839529729… up to 2.83952973, which the balance check then refuses as "Not enough").
 */
function unitsText(raw: bigint, decimals: number): string {
  if (raw <= 0n) return "";
  const step = 10n ** BigInt(Math.max(0, decimals - 8));
  return formatUnits((raw / step) * step, decimals);
}

function parseAmount(value: string, decimals: number): bigint | null {
  if (!/^\d*\.?\d*$/.test(value) || value === "" || value === ".") return null;
  try {
    return parseUnits(value, decimals);
  } catch {
    return null;
  }
}

interface Prefill {
  to: Token | null;
  usd: string | null;
  recipient: string | null;
  /** The token to send, as `tokenKey` writes it ("8453:0x833…", "792703809:epjf…"). */
  from: string | null;
  /** How much of `from`, in its own units. */
  amount: string | null;
}

/** Every link parameter the card reads (and drops from the address bar once read). */
const PREFILL_KEYS = ["to", "usd", "recipient", "from", "amount"];

/**
 * `/?to=qie&usd=5&recipient=0x…` (Todoku's "Not enough QIE", its Wallet and Receive): what to get, how many dollars of
 * it, and where it lands (a Todoku passkey wallet isn't the wallet people bridge from). A hand-off from the chat card
 * adds `from=<chainId>:<token address>&amount=<in that token>`, so the transfer opens exactly as it was priced.
 */
function readPrefill(): Prefill {
  if (typeof window === "undefined") return { to: null, usd: null, recipient: null, from: null, amount: null };
  const params = new URLSearchParams(window.location.search);
  const want = params.get("to")?.toLowerCase();
  const usd = Number(params.get("usd"));
  const recipient = params.get("recipient");
  const from = params.get("from")?.trim().toLowerCase();
  const amount = params.get("amount")?.trim();
  return {
    to: QIE_SIDE.find((t) => t.symbol.toLowerCase() === want) ?? null,
    usd: Number.isFinite(usd) && usd > 0 ? usd.toFixed(2).replace(/\.00$/, "") : null,
    recipient: recipient && /^0x[0-9a-fA-F]{40}$/.test(recipient) ? recipient : null,
    from: from && /^\d{1,12}:[a-z0-9_-]{1,96}$/.test(from) ? from : null,
    amount: amount && /^\d{1,18}(\.\d{1,18})?$/.test(amount) && Number(amount) > 0 ? amount : null,
  };
}

/** Tokens an unfinished bridge leaves behind: WQIE on a lane chain, and WBNB/WETH on QIE (no pool there). */
function isStranded(t: Token): boolean {
  return Boolean(laneWqieOf(t)) || [QIE_SIDE[3], QIE_SIDE[4]].some((s) => tokenKey(s) === tokenKey(t));
}

/** Where WBNB/WETH on QIE go home. */
function strandedHome(t: Token): Token {
  return tokenKey(t) === tokenKey(QIE_SIDE[3]) ? FAR.bnb : FAR.eth;
}

/** The bridge card: either side can be QIE, the flip swaps them; every route QIE's own bridge offers, priced live. */
export default function CardInner() {
  const { address, status: walletStatus } = useConnection();
  const { open, close } = useAppKit();
  const kitEvents = useAppKitEvents();
  const kitState = useAppKitState();
  const popular = usePopularTokens();
  const tokens = useMemo(() => {
    const seen = new Set(QIE_SIDE.map(tokenKey));
    // WQIE on BNB Chain and Ethereum too: an unfinished transfer leaves it there (the finish detector reads it).
    const laneWqie = [FAR.bscWqie, FAR.ethWqie];
    for (const t of laneWqie) seen.add(tokenKey(t));
    return [...QIE_SIDE, ...laneWqie, ...NON_EVM_TOKENS, ...(popular.data ?? []).filter((t) => t.chainId !== QIE_CHAIN_ID && !seen.has(tokenKey(t)))];
  }, [popular.data]);
  const evmHeld = useEvmHoldings(address, tokens);
  // Every wallet the person connected: Solana, Tron and TON holdings rank with the EVM ones by USD.
  const accounts = useVmAccounts();
  const connectVm = useConnectVm();
  const vmHeld = useVmHoldings(accounts);
  const holdings = useMemo(() => [...evmHeld.holdings, ...vmHeld.holdings].sort((a, b) => (b.usd ?? 0) - (a.usd ?? 0)), [evmHeld.holdings, vmHeld.holdings]);
  const loading = evmHeld.loading || vmHeld.loading;
  const known = useCallback((t: Token) => (vmOf(t.chainId) === "evm" ? evmHeld.known(t) : vmHeld.known(t)), [evmHeld, vmHeld]);
  const [prefill] = useState(readPrefill);
  const settings = useBridgeSettings(address, prefill.recipient);
  const runner = useRunner();
  const activity = useActivity(address);
  const [from, setFrom] = useState<Token | null>(null);
  const [to, setTo] = useState<Token | null>(prefill.to ?? QIE_NATIVE);
  /** What the user typed, in the token or in dollars (MetaMask's switch under the amount). */
  const [typed, setTyped] = useState(prefill.usd ?? "");
  const [usdMode, setUsdMode] = useState(prefill.usd !== null);
  /** A prefilled dollar amount still waiting for a token to send (a linked token, below, takes its place). */
  const [prefilled, setPrefilled] = useState(prefill.usd !== null && prefill.from === null);
  /** The linked token to send (`from=`), until it's found in the lists. */
  const [linkedFrom, setLinkedFrom] = useState(prefill.from);
  // The chains whose QIE-bridge step pays "the same address" (none for a swap on QIE itself).
  const guardChains = useMemo(() => {
    if (!from || !to) return [];
    const dir = directionOf(from, to);
    if (!dir || dir === "local") return [];
    if (isLanePair(to, from)) return [56, 1, QIE_CHAIN_ID];
    const bridge = planFor(from, to)?.find((l) => l.kind === "bridge");
    return bridge && bridge.kind === "bridge" ? [bridge.action.chainId, bridge.action.get.chainId] : [];
  }, [from, to]);
  const guard = useWalletGuard(address, guardChains);
  const [unitSwap, setUnitSwap] = useState<{ token: string; usd: string } | null>(null);
  const [maxSet, setMaxSet] = useState(false);
  /** What Max kept back for the network fee on a native coin ("Keeps 0.0004 ETH for gas"). */
  const [kept, setKept] = useState<string | null>(null);
  const [picking, setPicking] = useState<"from" | "to" | null>(null);
  const [chosen, setChosen] = useState<string | null>(null);
  const [reviewing, setReviewing] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  /** "Send from an exchange or another wallet": a Relay deposit address (A3). */
  const [depositOpen, setDepositOpen] = useState(false);
  /** "Have QIE on an exchange?": withdraw on the QIE network, watched here (A8). */
  const [exchangeOpen, setExchangeOpen] = useState(false);
  const [turns, setTurns] = useState(0);
  /** Why the card changed a side after a pick (rule 4), until the next pick. */
  const [notice, setNotice] = useState<Notice | null>(null);

  // A Solana or Tron wallet that failed to connect. AppKit's window says "Connection declined… a previous request is
  // still active" whatever went wrong, and keeps the real reason in its event stream (sent even with analytics off).
  // Close the window and say what happened on the card, with the one case people hit most: MetaMask has a Solana
  // address only for accounts made from the recovery phrase, never for an imported one.
  useEffect(() => {
    const data = kitEvents.data as { event?: string; properties?: { message?: string } } | undefined;
    if (data?.event !== "CONNECT_ERROR") return;
    const ns = kitState.activeChain;
    if (ns !== "solana" && ns !== "tron") return;
    void close();
    // Forget the attempt, so AppKit doesn't try that wallet again for this chain on every load (a request left
    // pending in MetaMask makes its next connect, the EVM one included, fail as "a previous request is still active").
    try {
      localStorage.removeItem(`@appkit/${ns}:connected_connector_id`);
      if (ns === "solana") localStorage.removeItem("@appkit/solana_wallet");
      const kept = (localStorage.getItem("@appkit/connected_namespaces") ?? "").split(",").filter((n) => n && n !== ns);
      localStorage.setItem("@appkit/connected_namespaces", kept.join(","));
    } catch {
      // Storage blocked (private mode): nothing was remembered either.
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- answering an event from AppKit, outside React
    setNotice({ text: COPY.vmConnectFailed(ns === "solana" ? "Solana" : "Tron", kitState.connectingWallet?.name ?? null, data.properties?.message) });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per AppKit event
  }, [kitEvents.timestamp]);

  /** Reopen a transfer here (from the banner, Activity or /t/<id>): this browser's copy if it has one, else the server's. */
  const resumeTransfer = useCallback(
    async (t: ServerTransfer) => {
      // A resumed plan keeps the person's own slippage setting (bug B21).
      if (t.kind === "plan") return runner.resumePlan(t, settings.slippageBps);
      const local = await getLocal(t.id);
      runner.resume({ ...localFromServer(t), ...(local ?? {}), deliver: t.deliver, recipient: t.recipient, sourceTx: t.tx.source ?? local?.sourceTx });
    },
    [runner, settings.slippageBps],
  );

  // The prefill is read once; drop it from the address bar so a reload starts clean.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (!PREFILL_KEYS.some((key) => params.has(key))) return;
    for (const key of PREFILL_KEYS) params.delete(key);
    const rest = params.toString();
    window.history.replaceState(null, "", rest ? `/app?${rest}` : "/app");
  }, []);

  // /?t=<id> (from Activity or a tracker page): continue that transfer in the card.
  useEffect(() => {
    if (!address || runner.phase !== "idle") return;
    const id = new URLSearchParams(window.location.search).get("t");
    if (!id) return;
    window.history.replaceState(null, "", "/app");
    void api
      .get(id)
      // Only the sender's wallet can sign its next step: say so instead of doing nothing (bug B21).
      .then((t) => (t.user.toLowerCase() === address.toLowerCase() ? resumeTransfer(t) : setNotice({ text: COPY.otherWallet(shortAddress(t.user)) })))
      .catch(() => undefined);
  }, [address, runner.phase, resumeTransfer]);

  // A linked token (`from=`) is picked once it's in the lists; an EVM token outside the popular list is looked up.
  const linkedAddress = linkedFrom?.split(":")[1] ?? "";
  const listed = linkedFrom ? tokens.find((t) => tokenKey(t) === linkedFrom) : undefined;
  const lookup = useTokenSearch(linkedFrom && !listed && popular.isSuccess && /^0x[0-9a-f]{40}$/.test(linkedAddress) ? linkedAddress : "");
  const linked = listed ?? lookup.data?.find((t) => tokenKey(t) === linkedFrom);
  // Set during render, like the dollar prefill below (React's "adjust state when props change" pattern).
  if (linkedFrom && linked) {
    setLinkedFrom(null);
    const next = adjustPick("from", linked, { from, to });
    setFrom(next.from);
    setTo(next.to);
    if (prefill.amount) {
      setTyped(prefill.amount);
      setUsdMode(false);
    }
  } else if (linkedFrom && popular.isSuccess && !listed && (lookup.isSuccess || lookup.isError || !/^0x/.test(linkedAddress))) {
    // Not a token the bridge knows: fall back to the dollar amount, if there was one.
    setLinkedFrom(null);
    if (prefill.usd !== null) setPrefilled(true);
  }

  const holding = useMemo(() => (from ? holdings.find((h) => tokenKey(h.token) === tokenKey(from)) : undefined), [from, holdings]);
  // A prefilled dollar amount starts from the holding that covers it best (off QIE), so one tap reaches Review.
  // Set during render (React's "adjust state when props change" pattern), once the balances are in.
  if (prefilled && !loading && holdings.length) {
    setPrefilled(false);
    if (!from) {
      const need = Number(typed) || 0;
      const offQie = holdings.filter((h) => h.token.chainId !== QIE_CHAIN_ID && (h.usd ?? 0) > 0);
      const best = offQie.find((h) => (h.usd ?? 0) >= need * 1.05) ?? offQie[0];
      if (best) setFrom(best.token);
    }
  }

  const fromChain = from ? findChain(from.chainId) : undefined;
  const livePrice = useTokenPrice(from);
  const usdEach = livePrice ?? (holding && holding.usd !== null && holding.amount > 0 ? holding.usd / holding.amount : null);
  /** The amount in the token's own units: typed directly, or converted from the dollars typed. */
  const amount = usdMode ? (from && usdEach && typed && Number(typed) > 0 ? tokenText(Number(typed) / usdEach, from.decimals) : "") : typed;
  const raw = from ? parseAmount(amount, from.decimals) : null;
  const settledRaw = useDebounced(raw, QUOTE_DEBOUNCE_MS);
  const direction = from && to ? directionOf(from, to) : null;

  const payee = settings.recipient.status === "ok" ? { address: settings.recipient.address, name: settings.recipient.name } : null;
  // The lane engine sends to someone after it lands (no quote change); every other pair prices the send itself.
  const laneQuote = to ? isLanePair(to, from) : false;
  // A Solana/Tron/TON source sends from that wallet; a Solana/Tron/TON destination is paid to the wallet there.
  const fromVm = from ? vmOf(from.chainId) : "evm";
  const toVm = to ? vmOf(to.chainId) : "evm";
  const origin = fromVm !== "evm" ? accounts[fromVm] : undefined;
  // A typed address for that chain (settings) wins over the connected wallet there; both are checked for the VM.
  const typedDest = toVm !== "evm" && isVmAddress(toVm, settings.recipientInput) ? settings.recipientInput.trim() : null;
  const destAddress = toVm !== "evm" ? (typedDest ?? accounts[toVm] ?? null) : null;
  const quote = useRoutes(
    from && to && direction && settledRaw
      ? { from, to, amount: settledRaw, user: address, origin, recipient: toVm !== "evm" ? destAddress : !laneQuote ? (payee?.address ?? null) : null, slippageBps: settings.slippageBps }
      : null,
  );
  const routes = useMemo(() => quote.data?.routes ?? [], [quote.data]);
  const unavailable = quote.data?.unavailable ?? [];
  const route = routes.find((r) => r.id === chosen && !r.conditions.some((c) => c.blocks)) ?? routes[0];
  // Stale = the price on screen belongs to another input. A background refresh of the same input keeps Review open.
  const stale = settledRaw !== raw || quote.isPlaceholderData || (quote.isFetching && !quote.data);

  // The lane engine lands native QIE; WQIE is one wrap after it. Plans land their own token.
  const lane = laneQuote;
  const deliver = to && lane && !isNative(to) ? "wqie" : "qie";
  const recipient = payee;
  const extraSignatures = lane ? (deliver === "wqie" ? 1 : 0) + (recipient ? 1 : 0) : 0;
  const look: RowLook = {
    symbol: to?.symbol ?? "",
    extraSignatures,
    // The lane's last step on QIE (a wrap, a send to someone) keeps a little QIE for its fee: show what arrives (B7).
    amountOf: (r: Route) => (r.kind === "lane" && (deliver === "wqie" || recipient) ? Math.max(0, outOf(r) - RESERVE) : outOf(r)),
  };
  const out = route ? look.amountOf(route) : 0;
  const minimum = unavailable
    .map((u) => u.minAmount)
    .filter((m): m is string => Boolean(m))
    .sort((a, b) => Number(a) - Number(b))[0];

  /** Set an amount in the token's units (Max, "Use X", a flip): the field shows the token again. */
  function applyAmount(value: string) {
    setTyped(value);
    setUsdMode(false);
    setMaxSet(false);
  }

  /** Switch the field between the token and dollars, keeping the same value. */
  function toggleUnit() {
    if (!from || !usdEach) return;
    if (usdMode) {
      // Untouched dollars give back exactly the token amount typed (cents would round it to 100.003).
      setTyped(unitSwap && unitSwap.usd === typed ? unitSwap.token : amount);
      setUsdMode(false);
    } else {
      const usd = amount && Number(amount) > 0 ? (Number(amount) * usdEach).toFixed(2) : "";
      setUnitSwap({ token: amount, usd });
      setTyped(usd);
      setUsdMode(true);
    }
  }

  /** Keep the pick; when the pair can't work, change the other side and say why (rule 4: never grey a token out). */
  function pick(side: "from" | "to", token: Token) {
    const next = adjustPick(side, token, { from, to });
    setFrom(next.from);
    setTo(next.to);
    setNotice(next.notice);
    setChosen(null);
    // Max was this token's balance: it means nothing for the next one.
    if (maxSet) applyAmount("");
  }

  function flip() {
    setTurns((t) => t + 1);
    setNotice(null);
    setFrom(to);
    setTo(from);
    setChosen(null);
    setMaxSet(false);
    setTyped(route && out > 0 ? String(Number(out.toFixed(6))) : "");
    setUsdMode(false);
  }

  const balance = !from
    ? { state: "known" as const, raw: 0n, text: "0" }
    : holding
      ? { state: "known" as const, raw: holding.raw, text: formatAmount(holding.amount) }
      : known(from)
        ? { state: "known" as const, raw: 0n, text: "0" }
        : { state: loading ? ("loading" as const) : ("unread" as const), raw: 0n, text: "" };
  const rung = ladder({
    wallet: address ? "connected" : walletStatus === "reconnecting" || walletStatus === "connecting" ? "restoring" : "none",
    walletOk: !guard || guard.ok,
    from,
    to,
    raw,
    balance,
    chainName: fromChain?.name ?? "",
    // Every pair can pay someone else (a final Relay leg, or a send after what lands), so only the name's own state matters.
    // On a Solana, Tron or TON destination the field holds that chain's address (checked above), not an EVM one.
    recipient:
      toVm !== "evm" || settings.recipient.status === "self"
        ? { status: "none" }
        : { status: settings.recipient.status, reason: settings.recipient.status === "bad" ? settings.recipient.reason : undefined },
    route,
    stale,
    fetching: quote.isFetching,
    error: quote.error?.message ?? null,
    minimum: minimum ? { amount: minimum, usd: usdEach !== null ? formatUsd(Number(minimum) * usdEach) : null } : null,
    unavailableRows: unavailable.length,
    notice: quote.data?.notices[0] ?? null,
    source: { vm: fromVm, connected: fromVm === "evm" || Boolean(origin) },
    dest: { vm: toVm, address: destAddress },
  });

  /** What a rung's button (or a notice's fix) does. */
  function run(act: Act) {
    switch (act.kind) {
      case "connect":
        return act.vm && act.vm !== "evm" ? connectVm(act.vm) : void open({ view: "Connect", namespace: "eip155" });
      case "review":
        return setReviewing(true);
      case "amount":
        return applyAmount(act.amount);
      case "pick":
        return setPicking(act.side);
      case "settings":
        return setSettingsOpen(true);
      case "pair":
        if (act.from !== undefined) setFrom(act.from);
        if (act.to !== undefined) setTo(act.to);
        setNotice(null);
        setChosen(null);
        if (maxSet) applyAmount("");
        if (act.from === null) setPicking("from");
        return;
    }
  }

  function setMax() {
    if (!holding || !from) return;
    // A native coin keeps this chain's network fee back: the route's own figure when there is one, else 2% (QIE: twice
    // its reserve), which is far above any of these chains' fees today.
    const line = route?.gas.find((g) => g.chainId === from.chainId);
    const keep = !isNative(from)
      ? 0
      : NON_EVM_KEEP[from.chainId] !== undefined
        ? Math.max(holding.amount * 0.02, NON_EVM_KEEP[from.chainId])
        : line && line.need !== "0"
          ? Number(formatUnits(BigInt(line.need), from.decimals)) * 1.2
          : Math.max(holding.amount * 0.02, from.chainId === QIE_CHAIN_ID ? RESERVE * 2 : 0);
    // In the token's own units: the balance minus what's kept for the fee, cut (never rounded up) to 8 decimals.
    const keepRaw = keep > 0 ? parseUnits(keep.toFixed(from.decimals), from.decimals) : 0n;
    setTyped(unitsText(holding.raw - keepRaw, from.decimals));
    setUsdMode(false);
    setMaxSet(true);
    setKept(keep > 0 ? formatAmount(keep) : null);
  }

  function startNew() {
    runner.reset();
    setTyped("");
    setUsdMode(false);
    setMaxSet(false);
    setChosen(null);
    void activity.refetch();
  }

  // Once a transfer starts, the card is its tracker until you start a new one.
  if (runner.phase !== "idle") {
    return (
      <div className="w-full rounded-[2.25rem] border border-border bg-card p-2 shadow-[0_24px_48px_-32px_rgba(22,22,23,0.25)]">
        <TrackerPanel runner={runner} onNew={startNew} />
      </div>
    );
  }

  const waiting = activity.open[0];
  // Finish detector (A9): bridge tokens left behind (WQIE on BNB Chain or Ethereum, WBNB/WETH on QIE), worth $0.50+.
  const stranded = !waiting && !from ? holdings.find((h) => isStranded(h.token) && (h.usd ?? 0) >= 0.5) : undefined;
  const slippageLabel = SLIPPAGE_OPTIONS.find((o) => o.value === settings.slippage)?.label ?? "Auto";
  const toChain = to ? findChain(to.chainId) : undefined;

  return (
    <div className="flex w-full flex-col gap-2">
      <div className="relative w-full rounded-[2.25rem] border border-border bg-card p-2 shadow-[0_24px_48px_-32px_rgba(22,22,23,0.25)]">
        <div className="flex items-center justify-between py-1.5 pl-3.5 pr-1.5">
          <h2 className="text-[1.0625rem] font-medium">Bridge</h2>
          <div className="flex items-center gap-0.5">
            <StatusPopover />
            <SettingsPopover settings={settings} open={settingsOpen} onOpenChange={setSettingsOpen} destVm={toVm} />
          </div>
        </div>

        {stranded ? (
          <button
            type="button"
            onClick={() => {
              const home = laneWqieOf(stranded.token) ? QIE_NATIVE : strandedHome(stranded.token);
              setFrom(stranded.token);
              setTo(home);
              setNotice(null);
              applyAmount(unitsText(stranded.raw, stranded.token.decimals));
            }}
            className="mb-2 flex w-full items-center gap-3 rounded-[1.6rem] bg-butter px-4 py-3 text-left text-sm text-foreground transition-transform active:scale-[0.99]"
          >
            <TokenLogo logo={stranded.token.logo} symbol={stranded.token.symbol} chain={findChain(stranded.token.chainId)} size={24} wrapped={stranded.token.wrapped} />
            <span className="min-w-0 flex-1">
              {formatAmount(stranded.amount)} {stranded.token.symbol} {COPY.strandedOn(findChain(stranded.token.chainId)?.name ?? "")}
            </span>
            <span className="shrink-0 font-semibold">Finish</span>
          </button>
        ) : null}

        {waiting ? (
          <button
            type="button"
            onClick={() => void resumeTransfer(waiting)}
            className="mb-2 flex w-full items-center gap-3 rounded-[1.6rem] bg-butter px-4 py-3 text-left text-sm text-foreground transition-transform active:scale-[0.99]"
          >
            <span aria-hidden className="size-2 animate-pulse rounded-full bg-live" />
            <span className="min-w-0 flex-1 truncate">
              {activity.open.length} in progress · {formatAmount(Number(formatUnits(BigInt(waiting.from.amount), waiting.from.decimals)))} {waiting.from.symbol} → {waiting.to?.symbol ?? "QIE"}
            </span>
            <span className="shrink-0 font-semibold">Continue</span>
          </button>
        ) : null}

        <div className="rounded-[1.6rem] bg-secondary/70 p-4 transition-shadow focus-within:shadow-[inset_0_0_0_1.5px_var(--ring)]">
          <div className="flex items-center justify-between gap-3">
            <label htmlFor="pay-amount" className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
              You send
            </label>
            {holding ? (
              <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <Wallet aria-hidden className="size-3.5" />
                <span className="font-mono">{formatAmount(holding.amount)}</span>
                <button type="button" onClick={setMax} className={cn("rounded-full px-2 py-0.5 font-medium transition-colors", maxSet ? "bg-foreground text-background" : "bg-foreground/10 text-foreground hover:bg-foreground/15")}>
                  Max
                </button>
              </span>
            ) : null}
          </div>
          <div className="mt-2 flex items-center gap-3">
            {usdMode ? <span className="-mr-2 font-display text-[2.6rem] font-semibold lg:text-[3.1rem] tracking-[-0.04em] text-muted-foreground">$</span> : null}
            <input
              id="pay-amount"
              inputMode="decimal"
              autoComplete="off"
              spellCheck={false}
              placeholder="0"
              value={typed}
              onChange={(e) => {
                setTyped(e.target.value.replace(",", "."));
                setMaxSet(false);
                // The pick's notice has done its job once an amount goes in; the card stays short (no scrolling).
                setNotice(null);
              }}
              className="w-full min-w-0 bg-transparent font-display text-[2.6rem] font-semibold lg:text-[3.1rem] tracking-[-0.04em] outline-none placeholder:text-muted-foreground/50"
            />
            <TokenButton token={from} onPick={() => setPicking("from")} />
          </div>
          <div className="mt-1 flex min-h-6 items-center justify-between gap-3 text-sm text-muted-foreground">
            {from && usdEach ? (
              <button
                type="button"
                onClick={toggleUnit}
                aria-label={usdMode ? `Enter the amount in ${from.symbol}` : "Enter the amount in dollars"}
                className="group -ml-1.5 inline-flex h-7 items-center gap-1.5 rounded-full px-1.5 font-mono text-sm transition-colors hover:bg-card hover:text-foreground"
              >
                {usdMode ? `${amount ? formatAmount(Number(amount)) : "0"} ${from.symbol}` : formatUsd(amount ? Number(amount) * usdEach : 0) || "$0.00"}
                <ArrowDownUp aria-hidden className="size-3.5 transition-transform group-active:rotate-180" />
              </button>
            ) : (
              <span />
            )}
            <span className="truncate">{maxSet && kept && from ? COPY.gasKeeps(kept, from.symbol) : fromChain ? `on ${fromChain.name}` : ""}</span>
          </div>
        </div>

        <div className="relative z-10 -my-[1.15rem] flex justify-center">
          <button
            type="button"
            onClick={flip}
            aria-label="Swap direction"
            className="group flex size-11 items-center justify-center rounded-2xl border-[5px] border-card bg-secondary text-foreground transition-[background-color,transform] hover:bg-border active:scale-90"
          >
            {/* Each click spins it half a turn (a spring, on top of the hover hint), so the swap reads as a swap. */}
            <motion.span aria-hidden className="flex" animate={{ rotate: turns * 180 }} transition={{ type: "spring", stiffness: 320, damping: 20 }}>
              <ArrowUpDown className="size-5 transition-transform duration-300 group-hover:rotate-180" />
            </motion.span>
          </button>
        </div>

        <div className="rounded-[1.6rem] bg-secondary/70 p-4">
          <div className="flex items-center justify-between gap-3">
            <span className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">{recipient ? "They get" : "You get"}</span>
            {recipient ? <span className="truncate font-mono text-xs text-muted-foreground">to {recipient.name ?? shortAddress(recipient.address)}</span> : null}
          </div>
          <div className="mt-2 flex items-center gap-3">
            <div className={cn("min-w-0 flex-1 transition-opacity", route && stale && "opacity-55")} aria-live="polite">
              {route ? (
                <NumberFlow value={out} format={{ maximumFractionDigits: out < 1 ? 6 : 4, minimumFractionDigits: 0 }} className="block truncate font-display text-[2.6rem] font-semibold lg:text-[3.1rem] leading-[1.2] tracking-[-0.04em]" />
              ) : quote.isFetching && settledRaw ? (
                <Skeleton className="my-2 h-10 w-40 rounded-xl" />
              ) : (
                <span className="block font-display text-[2.6rem] font-semibold lg:text-[3.1rem] leading-[1.2] tracking-[-0.04em] text-muted-foreground/50">0</span>
              )}
            </div>
            <TokenButton token={to} onPick={() => setPicking("to")} />
          </div>
          <div className="mt-1 flex min-h-6 items-center justify-between gap-3 text-sm text-muted-foreground">
            <span className="font-mono text-sm">{route?.usdOut ? formatUsd(route.usdOut) : ""}</span>
            <span className="truncate">{to ? (to.chainId === QIE_CHAIN_ID && isNative(to) ? "on QIE · pays gas there" : `on ${toChain?.name}`) : ""}</span>
          </div>
        </div>

        {notice ? (
          <div role="status" className="mx-1 mt-3 flex items-start gap-2.5 rounded-[18px] bg-butter/70 px-3.5 py-3 text-sm text-foreground">
            <Info aria-hidden className="mt-0.5 size-4 shrink-0" />
            <span className="min-w-0 flex-1">{notice.text}</span>
            {notice.fix ? (
              <button type="button" onClick={() => run(notice.fix!)} className="-my-1 h-8 shrink-0 rounded-full bg-card px-3 text-xs font-semibold ring-1 ring-border hover:bg-secondary">
                {notice.fix.label}
              </button>
            ) : null}
          </div>
        ) : null}

        {from && to && raw ? (
          <div className="px-1 pt-3">
            <RouteList
              routes={routes}
              unavailable={unavailable}
              selectedId={route?.id}
              onSelect={setChosen}
              look={look}
              fromSymbol={from.symbol}
              onUseAmount={applyAmount}
              asking={quote.isFetching && !routes.length}
              askingLabel={direction === "local" ? "Asking QIEDEX…" : direction === "out" ? "Asking QIE's bridge and Relay…" : "Asking Relay and QIE's bridge…"}
              updating={Boolean(route) && stale}
            />
            {/* The money can come from anywhere on that chain: an exchange withdrawal, another wallet. */}
            {lane && fromVm === "evm" && address && route && !route.conditions.some((c) => c.blocks) ? (
              <button type="button" onClick={() => setDepositOpen(true)} className="mt-2 w-full px-2 text-left text-sm text-muted-foreground underline-offset-2 hover:text-foreground hover:underline">
                {COPY.fromExchange(from.symbol)}
              </button>
            ) : null}
          </div>
        ) : null}

        <div className="p-1 pt-3">
          <Button
            variant={rung.tone === "fix" ? "secondary" : "default"}
            className={cn("h-14 w-full rounded-[1.4rem] text-base", rung.tone === "fix" && "ring-1 ring-border")}
            disabled={rung.disabled}
            onClick={rung.act ? () => run(rung.act!) : undefined}
          >
            <span className="truncate">{rung.label}</span>
          </Button>
        </div>
      </div>

      {rung.note ? (
        <p
          role={rung.note.tone === "error" ? "alert" : "status"}
          className={cn(
            "flex items-start gap-2 rounded-[18px] px-4 py-3 text-sm",
            rung.note.tone === "error" ? "bg-danger-surface text-destructive" : rung.note.tone === "warn" ? "bg-warning text-warning-foreground" : "bg-card text-muted-foreground ring-1 ring-border",
          )}
        >
          {rung.note.tone !== "info" ? <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" /> : null}
          {rung.note.text}
        </p>
      ) : loading && address ? (
        <p className="text-center font-mono text-xs text-muted-foreground">Reading your balances…</p>
      ) : null}

      {route && from && to && raw ? (
        <ReviewSheet
          open={reviewing}
          onOpenChange={setReviewing}
          route={route}
          from={from}
          to={to}
          amountText={amount}
          choice={{ deliver, amountOut: out, recipient, slippageLabel, extraSignatures }}
          requote={async () => {
            const { data } = await quote.refetch();
            return data?.routes.find((r) => r.id === route.id) ?? data?.routes[0];
          }}
          onConfirm={(fresh: Route) => {
            // The click that starts it unlocks sound, so the tracker's chime can play later (browsers require a gesture).
            unlockSound();
            setReviewing(false);
            // A Solana/Tron/TON destination is paid to the wallet there; otherwise to the recipient set in settings.
            const payTo = toVm !== "evm" && destAddress ? { address: destAddress, name: null } : recipient;
            if (fresh.kind === "plan") runner.startPlan(fresh, from, to, amount, raw, settings.slippageBps, payTo, origin);
            else runner.start(fresh, from, amount, raw, { deliver, recipient: recipient?.address ?? null, recipientName: recipient?.name ?? null, origin });
          }}
        />
      ) : null}
      {/* Native QIE wanted: an exchange withdrawal on the QIE network brings it (and its gas) in one step. */}
      {address && to && isNative(to) && to.chainId === QIE_CHAIN_ID && !from ? (
        <button type="button" onClick={() => setExchangeOpen(true)} className="mx-auto text-sm text-muted-foreground underline-offset-2 hover:text-foreground hover:underline">
          {COPY.fromExchangeQie}
        </button>
      ) : null}
      {address ? <ExchangeSheet open={exchangeOpen} onOpenChange={setExchangeOpen} address={address} /> : null}
      {from && raw && address && route && lane ? (
        <DepositSheet
          open={depositOpen}
          onOpenChange={setDepositOpen}
          from={from}
          amountText={amount}
          raw={raw}
          user={address}
          slippageBps={settings.slippageBps}
          recipient={recipient}
          onWatch={(deposit) => {
            unlockSound();
            setDepositOpen(false);
            runner.startDeposit(route, from, amount, raw, deposit, { deliver, recipient: recipient?.address ?? null, recipientName: recipient?.name ?? null });
          }}
        />
      ) : null}
      <TokenPicker
        open={picking !== null}
        onOpenChange={(next) => !next && setPicking(null)}
        title={picking === "to" ? "You get" : "You send"}
        chainIds={PICKER_CHAINS}
        tokens={tokens}
        holdings={holdings}
        current={picking === "to" ? to : from}
        onSelect={(t) => picking && pick(picking, t)}
      />
    </div>
  );
}
