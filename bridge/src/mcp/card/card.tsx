/**
 * The Todoku Bridge card, drawn in the chat by apps that show MCP Apps (bridge_quote and bridge_status open it).
 * It is the bridge's own card: React with the bridge's components, theme and fonts (see "views" below and card.css).
 * The person changes the tokens or the amount, picks a route, connects their own wallet by QR and signs each step;
 * Solana and Tron send by scanning a deposit address, TON by TON Connect; the card follows the transfer until the QIE
 * lands. Every read and record goes through the bridge's own tools (callServerTool), so the card holds no key and reads
 * no chain itself. Multi-leg routes and sends to someone else finish on Todoku Bridge's page, opened as priced.
 */
import { App, applyDocumentTheme } from "@modelcontextprotocol/ext-apps";
import NumberFlow from "@number-flow/react";
import { ArrowDownUp, ArrowRight, ArrowUpDown, ArrowUpRight, Check, ChevronLeft, Copy, Info, QrCode, Search, ShieldCheck, TriangleAlert, X } from "lucide-react";
import { motion } from "motion/react";
import { type ReactNode, useMemo } from "react";
import { createRoot } from "react-dom/client";
import { renderSVG } from "uqr";
import { formatUnits, type Hex, parseUnits } from "viem";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { TokenLogo } from "@/components/ui/token-logo";
import { findChain } from "@/engine/chains";
import type { Route as EngineRoute } from "@/engine/route";
import { QIE_FAMILY, type Token } from "@/engine/tokens";
import { TokenButton } from "@/features/card/token-button";
import { Amount, gasWords, ifItStops, Row } from "@/features/flow/review-parts";
import { StepList } from "@/features/flow/step-list";
import type { Phase as AppPhase, StepView as AppStep } from "@/features/flow/use-runner";
import { whereItStands } from "@/features/flow/where";
import { TokenRow } from "@/features/picker/token-row";
import { reviveRoute } from "@/features/routes/revive";
import { duration as routeDuration, outOf, RouteLegs, RouteList, type UnavailableRoute } from "@/features/routes/route-row";
import { assetUrl, setAssetBase } from "@/lib/asset";
import { formatAmount, formatUsd, shortAddress } from "@/lib/format";
import { cn } from "@/lib/utils";

import type { TonAccount, TonApp, TonMessage } from "./ton";
import type { Connected } from "./wallet";

/** The wallet's code (WalletConnect) loads only when someone connects, or comes back to a session they have. */
let walletCode: Promise<typeof import("./wallet")> | null = null;
const loadWallet = () => (walletCode ??= import("./wallet"));
/** TON Connect loads only when a TON source is picked, or this sandbox already has a TON session. */
let tonCode: Promise<typeof import("./ton")> | null = null;
const loadTon = () => (tonCode ??= import("./ton"));

// ── what the server sends ──
type Chain = { id: number; key: string; name: string; kind: string; logo: string; native: string; explorer: string; txPath: string };
type Config = { origin: string; todokuUrl: string; reownProjectId: string; chains: Chain[] };
type Tok = { chainId: number; address: string; symbol: string; name: string; decimals: number; logo?: string; wrapped?: boolean };
type Sign = { domain: Record<string, unknown>; types: Record<string, { name: string; type: string }[]>; primaryType: string; value: Record<string, unknown>; post: { endpoint: string; method: string; body: Record<string, unknown> } };
type Step = { id: string; kind: string; chainId: number; tx?: { to: string; data: string; value: string; gas?: string }; sign?: Sign; svm?: unknown; tvm?: unknown; ton?: unknown };
type Gas = { chainId: number; symbol: string; how: "held" | "keeps" | "gasless" | "relay" | "cover" | "short"; need: string; usd: number | null; have: string | null };
type Condition = { id: string; copy: string; blocks: boolean; fix?: { kind: string; label: string; amount?: string } };
type Route = {
  id: string;
  kind: "lane" | "plan";
  to: Tok;
  router: "relay" | "lifi" | "debridge";
  lane: "bsc" | "eth";
  legs: { provider: string }[];
  qieOut: string;
  qieOutMin: string;
  usdIn: number | null;
  usdOut: number | null;
  costs: { label: string; usd: number }[];
  etaSeconds: number;
  signatures: number;
  steps: Step[];
  requestId: string | null;
  gasTopup: { amount: string; usd: number } | null;
  conditions: Condition[];
  gas: Gas[];
  tags: string[];
};
type Quote = {
  routes: Route[];
  unavailable: { id: string; label: string; copy: string; minAmount: string | null }[];
  notices: string[];
  quotedAt: number;
  /** QIE's two lanes as the price saw them (the Live status). */
  lanes?: { bsc: { paused: boolean | null }; eth: { inLeftQie: number | string | null } };
};
type QuoteCard = { mode: "quote"; from: Tok; to: Tok; amount: string; user: string | null; recipient: string | null; origin?: string | null; link: string; quote: Quote };
type Transfer = {
  id: string;
  state: "started" | "filled" | "burned" | "done" | "refunded" | "failed" | "partial" | "stalled";
  user: string;
  lane: "bsc" | "eth";
  router: "relay" | "lifi" | "debridge";
  kind: "lane" | "plan";
  quotedQie: string;
  releasedQie: string | null;
  recipient: string | null;
  deliver: "qie" | "wqie";
  to: { chainId: number; symbol: string; decimals: number } | null;
  from: { chainId: number; token: string; symbol: string; decimals: number; amount: string };
  legs: { id: string; chainId: number; label: string; state: "pending" | "sent" | "landed" | "done"; tx: string | null }[] | null;
  tx: { source: string | null; fill: string | null; burn: string | null; release: string | null; refund: string | null; finish: string | null };
};
type TrackCard = { mode: "track"; transfer: Transfer; page: string };
type Tokens = { tokens: Tok[]; qie: Tok[]; nonEvm: Tok[] };

type View = "loading" | "main" | "pick" | "connect" | "ton" | "review" | "deposit" | "run";
type StepState = "todo" | "now" | "done" | "failed" | "skipped" | "refund";
type StepView = { id: string; label: string; chainId: number; who: "you" | "wait"; state: StepState; tx?: string; note?: string; eta?: number };
type Phase = "idle" | "running" | "waiting" | "done" | "refunded" | "failed";
/** One transfer as the card runs it (the body the bridge records once the first transaction exists). */
type Run = {
  id: string;
  /** A source signature or transaction went out: Try again watches for it instead of pricing a new one. */
  sent?: boolean;
  user: Hex;
  from: Tok;
  amount: string;
  usd: number | null;
  router: Route["router"];
  lane: Route["lane"];
  requestId: string | null;
  quotedQie: string;
  minQie: string;
  sourceTx?: string;
  via?: "deposit";
  done: string[];
};

const config = (window as unknown as { TODOKU_BRIDGE: Config }).TODOKU_BRIDGE;
// The bridge's images and fonts live on its own site; the card runs in the chat app's sandbox.
setAssetBase(config.origin);
for (const [family, file] of [
  ["Funnel Sans", "funnel-sans"],
  ["Funnel Display", "funnel-display"],
  ["Geist Mono", "geist-mono"],
] as const) {
  const face = new FontFace(family, `url(${config.origin}/fonts/${file}.woff2)`, { weight: "100 900", display: "swap" });
  void face.load().then((loaded) => document.fonts.add(loaded)).catch(() => {});
}
const root = document.getElementById("root")!;
const app = new App({ name: "todoku-bridge-card", version: "1.0.0" }, {}, { autoResize: true });

const QIE = config.chains.find((c) => c.key === "qie")!;
const LANE = { bsc: { chainId: 56, name: "BNB Chain" }, eth: { chainId: 1, name: "Ethereum" } } as const;
const ROUTER = { relay: "Relay", lifi: "LI.FI", debridge: "deBridge" } as const;
const POLL_MS = 3_000;
/** A quote's transactions go out only while this fresh; older ones are priced again first. */
const FRESH_MS = 50_000;
const WALLETS = ["metamask", "trust", "rainbow", "coinbase", "walletconnect"];
const FIRST = ["USDC", "USDT", "USDC.E", "DAI", "WETH", "WBTC", "CBBTC", "WBNB"];
const PICK_ORDER = ["base", "ethereum", "bsc", "arbitrum", "optimism", "polygon", "avalanche", "solana", "tron", "ton"];

// ── state ──
let view: View = "loading";
let from: Tok | null = null;
let to: Tok | null = null;
let amountText = "";
let amountRaw = "";
let recipient: string | null = null;
let link = "";
let quote: Quote | null = null;
let quotedAt = 0;
let quoting = false;
let quoteSeq = 0;
let quoteError = "";
/** The wallet the quote's steps were built for (Relay builds them for one address; before a wallet, a placeholder). */
let quotedFor: string | null = null;
let routeId: string | null = null;
let allRoutes = false;
let me: Connected | null = null;
let wcUri = "";
let connectError = "";
let afterConnect: (() => void) | null = null;
let picking: "from" | "to" = "from";
let pickChain: number | null = null;
let pickQuery = "";
let tokens: Tokens | null = null;
let searched: Tok[] | null = null;
let searchSeq = 0;
let deposit: { address: string; requestId: string; wqieOut: string; wqieMin: string } | null = null;
/** A Solana or Tron source: the person's own address there, where Relay sends a refund. */
let refundOn = "";
/** A TON source: the TON wallet that sends it (TON Connect), and the one the current price was made for. */
let ton: TonAccount | null = null;
let pricedTon: string | null = null;
let tonApp: TonApp = "tonkeeper";
let tonLink = "";
let tonError = "";
let steps: StepView[] = [];
let phase: Phase = "idle";
let runError = "";
let run: Run | null = null;
let transfer: Transfer | null = null;
let page = "";
let landed: bigint | null = null;
let copied = "";
/** The amount typed in dollars (the bridge's own unit switch). */
let usdMode = false;
let usdText = "";
/** Half-turns of the flip button (it spins on each flip). */
let turns = 0;
/** Why the card has nothing to show (a tool error). */
let failure = "";
let busy = false;
let answered = false;
let quoteTimer: ReturnType<typeof setTimeout> | undefined;
let searchTimer: ReturnType<typeof setTimeout> | undefined;
let watchTimer: ReturnType<typeof setTimeout> | undefined;

// ── small helpers ──
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const chainOf = (id: number) => config.chains.find((c) => c.id === id);
const chainName = (id: number) => chainOf(id)?.name ?? "";
const isEvm = (id: number) => chainOf(id)?.kind === "evm";
/** Solana and Tron send by scanning a deposit address (Relay has none on TON). */
const scansIn = (id: number) => ["svm", "tvm"].includes(chainOf(id)?.kind ?? "");
const isTon = (id: number) => chainOf(id)?.kind === "ton";
/** The chain's own coin, as Relay names it on Solana (System Program) and Tron. */
const NON_EVM_NATIVE = ["11111111111111111111111111111111", "T9yD14Nj9j7xAB4dbGeiX9h8unkKHxuWwb"];
/** Roughly the address a chain uses (the server checks it properly). */
const looksLike = (id: number, a: string) => (chainOf(id)?.kind === "svm" ? /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(a) : /^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(a));
function num(raw: string | bigint, decimals: number): string {
  const n = Number(formatUnits(BigInt(raw), decimals));
  if (n === 0) return "0";
  return n.toLocaleString("en-US", { maximumFractionDigits: n < 1 ? 6 : n < 1000 ? 4 : 2 });
}
const usd = (n: number | null | undefined) => (n === null || n === undefined ? "" : `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
const tools = () => Boolean(app.getHostCapabilities()?.serverTools);
const newId = () => {
  const bytes = crypto.getRandomValues(new Uint8Array(10));
  return `t_${Array.from(bytes, (b) => b.toString(36).padStart(2, "0")).join("").slice(0, 16)}`;
};
const store = {
  get(key: string): string | null {
    try {
      return localStorage.getItem(`todoku-bridge:${key}`);
    } catch {
      return null;
    }
  },
  del(key: string) {
    try {
      localStorage.removeItem(`todoku-bridge:${key}`);
    } catch {
      // Nothing stored.
    }
  },
  set(key: string, value: string) {
    try {
      localStorage.setItem(`todoku-bridge:${key}`, value);
    } catch {
      // A chat app without storage: the transfer still runs; only a reopened card won't find it by itself.
    }
  },
};

function textOf(result: { content?: { type: string; text?: string }[] }): string {
  return (result.content?.find((p) => p.type === "text")?.text ?? "That didn’t work. Try again.").slice(0, 220);
}
async function call<T>(name: string, args: Record<string, unknown>): Promise<{ ok: true; data: T } | { ok: false; error: string }> {
  try {
    const result = await app.callServerTool({ name, arguments: args });
    if (result.isError) return { ok: false, error: textOf(result as never) };
    return { ok: true, data: result.structuredContent as T };
  } catch {
    return { ok: false, error: "Couldn’t reach Todoku Bridge. Try again." };
  }
}
async function must<T>(name: string, args: Record<string, unknown>): Promise<T> {
  const r = await call<T>(name, args);
  if (!r.ok) throw new Error(r.error);
  return r.data;
}
function tellModel(text: string): void {
  app.updateModelContext({ content: [{ type: "text", text }] }).catch(() => {});
}
async function open(url: string): Promise<void> {
  await app.openLink({ url }).catch(() => {});
}

/** "You declined" for a wallet's no, and a short reason for anything else. */
function walletError(error: unknown): string {
  const e = error as { code?: number; message?: string; shortMessage?: string; cause?: { code?: number } } | null;
  const text = `${e?.shortMessage ?? ""} ${e?.message ?? ""}`;
  if (e?.code === 4001 || e?.code === 5000 || e?.cause?.code === 4001 || /reject|denied|declin|cancel/i.test(text)) return "You declined in your wallet. Nothing was sent.";
  return (e?.shortMessage ?? e?.message ?? "Your wallet couldn’t do that.").split("\n")[0].slice(0, 180);
}

// ── icons ──
const MARK =
  '<svg class="mark" viewBox="0 0 32 32" role="img" aria-label="Todoku"><rect width="32" height="32" rx="8" fill="#161617"/>' +
  '<path d="M12.6 9.5h3v3.6h3.9v2.9h-3.9v5.3c0 .8.4 1.2 1.2 1.2h2.7v2.9h-3.3c-2.4 0-3.6-1.2-3.6-3.6V16h-2.1v-2.9h2.1z" fill="#f2efe9"/>' +
  '<circle cx="21.6" cy="10.4" r="2.5" fill="#ff5a1f"/></svg>';
// ── the quote ──
const out = () => Boolean(from && from.chainId === QIE.id);
const chosen = (): Route | null => quote?.routes.find((r) => r.id === routeId) ?? quote?.routes[0] ?? null;
const blocking = (r: Route | null) => r?.conditions.find((c) => c.blocks) ?? null;

/** Why this transfer can't be signed in the card (it finishes on Todoku Bridge's page), or null when it can. */
function elsewhere(r: Route | null): string | null {
  if (!from) return null;
  if (!isEvm(from.chainId) && !scansIn(from.chainId) && !isTon(from.chainId)) return `${chainName(from.chainId)} wallets connect on Todoku Bridge’s page. It opens with ${r?.usdIn ? `${usd(r.usdIn)} of ` : ""}${to?.symbol ?? "QIE"} to get; pick ${from.symbol} on ${chainName(from.chainId)} there.`;
  if (r?.kind === "plan") return "This route has more legs than the card runs. Todoku Bridge’s page runs it, step by step.";
  if (recipient) return "Sending to someone else finishes on Todoku Bridge’s page.";
  return null;
}

function applyQuote(card: QuoteCard): void {
  from = card.from;
  to = card.to;
  amountRaw = card.amount;
  // The exact amount, never a rounded one: it is what gets priced again and what a deposit must match.
  amountText = formatUnits(BigInt(card.amount), card.from.decimals);
  quotedFor = card.user;
  recipient = card.recipient;
  link = card.link;
  quote = card.quote;
  quotedAt = Date.now();
  quoteError = "";
  if (!quote.routes.some((r) => r.id === routeId)) routeId = quote.routes[0]?.id ?? null;
}

/** The amount typed is the amount priced (no rounding, no stale edit). */
function samePriced(): boolean {
  if (!from) return false;
  try {
    return parseUnits(amountText.trim(), from.decimals).toString() === amountRaw;
  } catch {
    return false;
  }
}
/** A route can be signed only when its price is for exactly this amount, this wallet, and still fresh. */
function signable(): boolean {
  const tonReady = !from || !isTon(from.chainId) || Boolean(ton && pricedTon === ton.raw);
  return Boolean(quote && !quoting && me && tonReady && quotedFor && quotedFor.toLowerCase() === me.address.toLowerCase() && samePriced() && Date.now() - quotedAt <= FRESH_MS);
}

async function requote(): Promise<boolean> {
  if (!from || !to || !tools()) return false;
  const seq = ++quoteSeq;
  const amount = amountText.trim();
  if (!/^\d+(\.\d+)?$/.test(amount) || Number(amount) <= 0) {
    quote = null;
    quoteError = amount ? "Type an amount" : "";
    render();
    return false;
  }
  quoting = true;
  render();
  const r = await call<QuoteCard>("bridge_quote", {
    fromChain: chainOf(from.chainId)?.key ?? String(from.chainId),
    fromToken: from.address,
    amount,
    toChain: chainOf(to.chainId)?.key ?? String(to.chainId),
    toToken: to.address,
    ...(me ? { user: me.address } : {}),
    ...(recipient ? { recipient } : {}),
    ...(ton && isTon(from.chainId) ? { origin: ton.raw } : {}),
  });
  if (seq !== quoteSeq) return false;
  quoting = false;
  if (r.ok && r.data?.mode === "quote") {
    applyQuote(r.data);
    pricedTon = r.data.origin && ton && isTon(from.chainId) ? ton.raw : null;
  }
  else quoteError = r.ok ? "No price came back. Try again." : r.error;
  render();
  return r.ok;
}
function scheduleQuote(ms = 600): void {
  clearTimeout(quoteTimer);
  quoteTimer = setTimeout(() => void requote(), ms);
}

/** The chosen route, priced again when it isn't exactly this amount, for this wallet, and fresh; null if it can't be. */
async function freshRoute(): Promise<Route | null> {
  if (!signable()) await requote();
  return signable() ? chosen() : null;
}

/** The connected wallet signs with one address on every chain this transfer touches. */
async function sameAddress(chainIds: number[]): Promise<void> {
  const wallet = await loadWallet();
  for (const chainId of chainIds) {
    const account = wallet.accountOn(chainId);
    if (!account) throw new Error(`${me?.name ?? "Your wallet"} didn’t allow ${chainName(chainId)}. Connect again and allow it.`);
    if (account.toLowerCase() !== me!.address.toLowerCase()) throw new Error(`${me?.name ?? "Your wallet"} uses another address on ${chainName(chainId)}. Use one address on every chain.`);
  }
}

// ── the wallet ──
function walletGone(): void {
  me = null;
  render();
}
async function connectWallet(then?: () => void): Promise<void> {
  afterConnect = then ?? null;
  view = "connect";
  wcUri = "";
  connectError = "";
  render();
  try {
    const wallet = await loadWallet();
    me = await wallet.connect(
      config,
      (uri) => {
        wcUri = uri;
        render();
      },
      walletGone,
    );
    tellModel(`The person connected the wallet ${me.address} in the Todoku Bridge card.`);
    view = "main";
    wcUri = "";
    await requote();
    const next = afterConnect;
    afterConnect = null;
    next?.();
  } catch (error) {
    if (view !== "connect") return;
    wcUri = "";
    const why = walletError(error);
    connectError = why.startsWith("You declined") ? "You declined the connection in your wallet." : "Your wallet didn’t connect. Try a new code.";
    render();
  }
}

// ── running a transfer ──
function patch(id: string, next: Partial<StepView>): void {
  steps = steps.map((s) => (s.id === id ? { ...s, ...next } : s));
  render();
}
function sourceLabel(step: Step, t: Tok, amount: string): string {
  const chain = chainName(step.chainId);
  if (step.id.startsWith("approve")) return `Allow ${t.symbol} on ${chain}`;
  if (step.sign) return `Sign to send ${amount} ${t.symbol} · no gas`;
  if (step.id.startsWith("deposit")) return `Send ${amount} ${t.symbol} on ${chain}`;
  return `Sign on ${chain}`;
}
function laterSteps(lane: Run["lane"], router: Run["router"], fillEta: number): StepView[] {
  const l = LANE[lane];
  return [
    { id: "fill", label: `${ROUTER[router]} moves it to ${l.name}`, chainId: l.chainId, who: "wait", state: "todo", eta: fillEta },
    { id: "cover", label: `Gas on ${l.name}`, chainId: l.chainId, who: "wait", state: "todo" },
    { id: "burn", label: "Release your QIE", chainId: l.chainId, who: "you", state: "todo", note: `One signature on ${l.name}` },
    { id: "release", label: "QIE lands on QIE", chainId: QIE.id, who: "wait", state: "todo", eta: lane === "bsc" ? 60 : 900 },
  ];
}

/** A transaction landed (its receipt), or Relay saw the deposit it was for (a wallet may replace the first hash). */
async function landedTx(chainId: number, hash: string, requestId: string | null): Promise<string> {
  const until = Date.now() + 20 * 60_000;
  while (Date.now() < until) {
    const r = await call<{ receipt: "success" | "reverted" | null }>("bridge_chain", { chainId, hash });
    if (r.ok && r.data.receipt === "success") return hash;
    if (r.ok && r.data.receipt === "reverted") throw new Error(`That transaction failed on ${chainName(chainId)}. Nothing moved.`);
    if (requestId) {
      const seen = await call<{ inTx: string | null }>("bridge_relay_seen", { requestId });
      if (seen.ok && seen.data.inTx) return seen.data.inTx;
    }
    await sleep(POLL_MS);
  }
  throw new Error("Still waiting for the network. Try again to keep watching.");
}
async function relaySaw(requestId: string, waitMs: number): Promise<string> {
  const until = Date.now() + waitMs;
  while (Date.now() < until) {
    const r = await call<{ state: string; inTx: string | null }>("bridge_relay_seen", { requestId });
    if (r.ok && r.data.inTx) return r.data.inTx;
    if (r.ok && r.data.state === "refunded") throw new Error("Relay sent it back on the chain it came from.");
    await sleep(POLL_MS);
  }
  throw new Error("Relay hasn’t seen it yet. If it went out, it will show up: try again in a minute.");
}
/** A deposit address's money arriving: Relay's request for it (an open address makes its own), and the deposit. */
async function depositSaw(requestId: string, address: string, waitMs: number): Promise<{ requestId: string; inTx: string }> {
  const until = Date.now() + waitMs;
  while (Date.now() < until) {
    const r = await call<{ requestId: string; state: string; inTx: string | null }>("bridge_relay_seen", { requestId, depositAddress: address });
    if (r.ok && r.data.inTx) return { requestId: r.data.requestId || requestId, inTx: r.data.inTx };
    if (r.ok && r.data.state === "refunded") throw new Error("Relay sent it back on the chain it came from.");
    await sleep(POLL_MS);
  }
  throw new Error("Relay hasn’t seen it yet. If it went out, it will show up: try again in a minute.");
}
/** Gas on a chain before a signature: what the wallet holds, or Todoku's fee cover, waited for. */
async function haveGas(chainId: number, need: bigint, ask: () => Promise<{ ok: boolean; error?: string }>): Promise<"held" | "covered"> {
  const read = async () => {
    const r = await call<{ balance: string | null }>("bridge_chain", { chainId, address: me!.address });
    return r.ok && r.data.balance !== null ? BigInt(r.data.balance) : 0n;
  };
  let balance = await read();
  if (balance >= need) return "held";
  const asked = await ask();
  if (!asked.ok && !/already on its way/i.test(asked.error ?? "")) throw new Error(asked.error ?? "Todoku couldn’t send the fee.");
  const enough = (need * 4n) / 5n;
  const until = Date.now() + 120_000;
  while (balance < enough && Date.now() < until) {
    await sleep(POLL_MS);
    balance = await read();
  }
  if (balance < enough) throw new Error(`Needs about ${Number(formatUnits(need, 18)).toPrecision(2)} ${chainOf(chainId)?.native ?? ""} on ${chainName(chainId)} for the network fee.`);
  return "covered";
}
async function watchTransfer(id: string, done: (t: Transfer) => boolean): Promise<Transfer> {
  const until = Date.now() + 3 * 3_600_000;
  while (Date.now() < until) {
    const r = await call<{ transfer: Transfer }>("bridge_view", { id });
    if (r.ok) {
      transfer = r.data.transfer;
      if (done(transfer)) return transfer;
    }
    await sleep(POLL_MS);
  }
  throw new Error("Still waiting on the network. The transfer page follows it; ask your AI where it is later.");
}
function save(r: Run): void {
  store.set(`run:${r.id}`, JSON.stringify(r));
  if (quote) store.set(`quote:${quote.quotedAt}`, r.id);
}

async function signSource(route: Route, r: Run): Promise<void> {
  const source = isEvm(r.from.chainId) ? route.gas.find((g) => g.chainId === r.from.chainId) : undefined;
  if (source?.how === "cover") {
    const both = LANE[r.lane].chainId === r.from.chainId;
    const got = await haveGas(r.from.chainId, BigInt(source.need), async () => {
      patch("gas-source", { state: "now" });
      return call("bridge_cover", { source: { steps: both ? ["source", "burn"] : ["source"], chainId: r.from.chainId, user: r.user, token: r.from.address } });
    });
    patch("gas-source", got === "held" ? { state: "skipped", note: "You have it" } : { state: "done", note: "Paid by Todoku" });
  }
  for (const step of route.steps) {
    if (r.done.includes(step.id)) continue;
    if (step.ton) {
      // TON: the TON wallet approves Relay's messages; Relay's record of the deposit is the source transaction.
      patch(step.id, { state: "now", note: `Open ${ton?.name ?? "your TON wallet"} to approve` });
      await (await loadTon()).send((step.ton as { messages: TonMessage[] }).messages);
      r.sent = true;
      save(r);
      if (step === route.steps.at(-1)) {
        patch(step.id, { note: "Waiting for Relay to see it" });
        if (!r.requestId) throw new Error("Relay gave this route no request to follow.");
        r.sourceTx = await relaySaw(r.requestId, 15 * 60_000);
        save(r);
        patch(step.id, { tx: r.sourceTx });
      }
      r.done.push(step.id);
      save(r);
      patch(step.id, { state: "done", note: undefined });
      continue;
    }
    patch(step.id, { state: "now", note: `Open ${me!.name} to approve` });
    if (step.sign) {
      const signature = await (await loadWallet()).signTypedData(config, r.user, step.chainId, step.sign);
      const answer = await must<{ steps: Step[] }>("bridge_permit", { endpoint: step.sign.post.endpoint, body: step.sign.post.body, signature });
      r.sent = true;
      save(r);
      for (const next of answer.steps) {
        if (!next.tx) continue;
        const hash = await (await loadWallet()).sendTransaction(config, r.user, next.chainId, next.tx);
        await landedTx(next.chainId, hash, null);
      }
      patch(step.id, { note: "Relay is moving it" });
      if (!r.requestId) throw new Error("Relay gave this route no request to follow.");
      r.sourceTx = await relaySaw(r.requestId, 5 * 60_000);
      save(r);
      patch(step.id, { tx: r.sourceTx });
    } else if (step.tx) {
      const hash = await (await loadWallet()).sendTransaction(config, r.user, step.chainId, step.tx);
      patch(step.id, { tx: hash, note: `Waiting for ${chainName(step.chainId)}` });
      const isDeposit = step.id.startsWith("deposit") || step === route.steps.at(-1);
      if (isDeposit) {
        r.sent = true;
        r.sourceTx = hash;
        save(r);
        r.sourceTx = await landedTx(step.chainId, hash, r.requestId);
        patch(step.id, { tx: r.sourceTx });
      } else await landedTx(step.chainId, hash, null);
    } else continue;
    r.done.push(step.id);
    save(r);
    patch(step.id, { state: "done", note: undefined });
  }
}

/** The release on BNB Chain or Ethereum: gas first (the wallet's, Relay's top-up or Todoku's cover), then one signature. */
async function release(t: Transfer): Promise<void> {
  if (!me) throw new Error("Connect the wallet that sent this transfer.");
  const l = LANE[t.lane];
  // A release already sent from this card is followed, never asked for twice.
  const sentBurn = store.get(`burn:${t.id}`);
  if (sentBurn) {
    patch("cover", { state: "skipped" });
    patch("burn", { state: "now", tx: sentBurn, note: `Waiting for ${l.name}` });
    try {
      await landedTx(l.chainId, sentBurn, null);
    } catch (error) {
      if (/failed on/.test((error as Error).message)) store.del(`burn:${t.id}`);
      throw error;
    }
    const recorded = await call<{ transfer: Transfer }>("bridge_record", { id: t.id, burnTx: sentBurn });
    if (recorded.ok) transfer = recorded.data.transfer;
    patch("burn", { state: "done", note: undefined });
    return;
  }
  await sameAddress([l.chainId]);
  type Release = { chainId: number; tx: { to: string; data: string; value: string }; amount: string; gas: { enough: boolean; have: string; need: string; symbol: string } };
  let rel = await must<Release>("bridge_release", { id: t.id, user: me.address });
  if (!rel.gas.enough) {
    patch("cover", { state: "now", note: "Todoku sends a little for the fee" });
    await haveGas(l.chainId, parseUnits(rel.gas.need, 18), () => call("bridge_cover", { transferId: t.id }));
    patch("cover", { state: "done", note: "Paid by Todoku" });
    rel = await must<Release>("bridge_release", { id: t.id, user: me.address });
  } else patch("cover", { state: "skipped", note: "You have it" });
  patch("burn", { state: "now", label: `Release ${num(rel.amount, 18)} QIE`, note: `Open ${me.name} to approve` });
  const hash = await (await loadWallet()).sendTransaction(config, me.address, rel.chainId, rel.tx);
  store.set(`burn:${t.id}`, hash);
  patch("burn", { tx: hash, note: `Waiting for ${l.name}` });
  try {
    await landedTx(rel.chainId, hash, null);
  } catch (error) {
    if (/failed on/.test((error as Error).message)) store.del(`burn:${t.id}`);
    throw error;
  }
  const recorded = await call<{ transfer: Transfer }>("bridge_record", { id: t.id, burnTx: hash });
  if (recorded.ok) transfer = recorded.data.transfer;
  patch("burn", { state: "done", note: undefined });
}

/** After the deposit: record it, wait for the fill, release, and wait for the QIE. Resumable at any point. */
async function finish(r: Run): Promise<void> {
  patch("fill", { state: "now" });
  const existing = await call<{ transfer: Transfer }>("bridge_view", { id: r.id });
  transfer = existing.ok
    ? existing.data.transfer
    : (
        await must<{ transfer: Transfer }>("bridge_record", {
          create: {
            id: r.id,
            user: r.user,
            from: { chainId: r.from.chainId, token: r.from.address, symbol: r.from.symbol, decimals: r.from.decimals, amount: r.amount, usd: r.usd },
            router: r.router,
            lane: r.lane,
            requestId: r.requestId,
            quotedQie: r.quotedQie,
            minQie: r.minQie,
            sourceTx: r.sourceTx,
            ...(r.via ? { via: r.via } : {}),
            deliver: "qie",
            recipient: null,
          },
        })
      ).transfer;
  page = `${config.origin}/t/${r.id}`;
  tellModel(`Todoku Bridge transfer ${r.id} started: ${num(r.amount, r.from.decimals)} ${r.from.symbol} on ${chainName(r.from.chainId)} → about ${num(r.quotedQie, 18)} QIE. bridge_status with this id shows where it stands.`);
  await carryOn(transfer);
}

async function carryOn(t: Transfer): Promise<void> {
  const filled = t.state === "started" ? await watchTransfer(t.id, (x) => x.state !== "started") : t;
  if (filled.state === "refunded") {
    patch("fill", { state: "refund", tx: filled.tx.refund ?? undefined, note: `${ROUTER[filled.router]} sent your ${filled.from.symbol} back on ${chainName(filled.from.chainId)}` });
    phase = "refunded";
    tellModel(`Todoku Bridge transfer ${t.id} was refunded on ${chainName(filled.from.chainId)}.`);
    render();
    return;
  }
  patch("fill", { state: "done", tx: filled.tx.fill ?? undefined });
  if (!filled.tx.burn) await release(filled);
  else {
    patch("cover", { state: "skipped" });
    patch("burn", { state: "done", tx: filled.tx.burn });
  }
  patch("release", { state: "now" });
  const done = await watchTransfer(t.id, (x) => x.state === "done" || x.state === "failed");
  if (done.state === "failed") throw new Error("QIE’s bridge didn’t release it. Todoku is looking at it; your transfer page has the details.");
  landed = BigInt(done.releasedQie ?? done.quotedQie);
  patch("release", { state: "done", tx: done.tx.release ?? undefined, note: `${num(landed, 18)} QIE arrived` });
  phase = "done";
  tellModel(`Todoku Bridge transfer ${t.id} is done: ${num(landed, 18)} QIE landed at ${done.user} on QIE.`);
  render();
}

async function guarded(work: () => Promise<void>): Promise<void> {
  if (busy) return;
  busy = true;
  phase = "running";
  runError = "";
  render();
  try {
    await work();
  } catch (error) {
    runError = walletError(error);
    const current = steps.find((s) => s.state === "now");
    if (current) patch(current.id, { state: "failed", note: runError });
    phase = "failed";
    render();
  } finally {
    busy = false;
  }
}

async function startRun(): Promise<void> {
  if (!me || !from) return;
  const route = await freshRoute();
  if (!route || blocking(route) || elsewhere(route) || !route.steps.length) {
    if (!route && !quoteError) quoteError = "Couldn’t price this for your wallet just now. Try again.";
    view = "main";
    render();
    return;
  }
  try {
    // A TON source sends from the TON wallet; the EVM wallet signs only the release.
    await sameAddress(isEvm(from.chainId) ? [from.chainId, LANE[route.lane].chainId] : [LANE[route.lane].chainId]);
  } catch (error) {
    quoteError = (error as Error).message;
    view = "main";
    render();
    return;
  }
  const amount = num(amountRaw, from.decimals);
  run = { id: newId(), user: me.address, from, amount: amountRaw, usd: route.usdIn, router: route.router, lane: route.lane, requestId: route.requestId, quotedQie: route.qieOut, minQie: route.qieOutMin, done: [] };
  const coverFirst = isEvm(from.chainId) && route.gas.find((g) => g.chainId === from!.chainId)?.how === "cover";
  steps = [
    ...(coverFirst ? [{ id: "gas-source", label: `Todoku sends a little ${chainOf(from.chainId)?.native ?? ""} for the fee`, chainId: from.chainId, who: "wait" as const, state: "todo" as StepState }] : []),
    ...route.steps.map((s) => ({ id: s.id, label: sourceLabel(s, from!, amount), chainId: s.chainId, who: "you" as const, state: "todo" as StepState })),
    ...laterSteps(route.lane, route.router, Math.max(5, route.etaSeconds - 60)),
  ];
  transfer = null;
  landed = null;
  view = "run";
  const r = run;
  await guarded(async () => {
    await signSource(route, r);
    await finish(r);
  });
}

function retry(): void {
  steps = steps.map((s) => (s.state === "failed" ? { ...s, state: "todo", note: undefined } : s));
  if (transfer) {
    const t = transfer;
    void guarded(() => carryOn(t));
  } else if (run?.sourceTx) {
    const r = run;
    void guarded(() => finish(r));
  } else if (run?.sent && run.requestId) {
    // The deposit or the permit went out: keep watching for Relay to see it instead of asking again.
    const r = run;
    void guarded(async () => {
      patch(steps.find((s) => s.who === "you")?.id ?? "fill", { state: "now", note: "Waiting for Relay to see it" });
      r.sourceTx = await relaySaw(r.requestId!, 30 * 60_000);
      save(r);
      await finish(r);
    });
  } else {
    // Nothing went out yet: price it again and look before signing.
    run = null;
    view = "review";
    void requote();
  }
}

/** Sent from an exchange or any wallet to Relay's deposit address; the release is still the person's own signature. */
async function startDeposit(): Promise<void> {
  if (!me || !from) return;
  if (!samePriced()) {
    quoteError = "Wait for the new price first.";
    render();
    return;
  }
  try {
    await sameAddress([LANE.bsc.chainId]);
  } catch (error) {
    quoteError = (error as Error).message;
    render();
    return;
  }
  view = "deposit";
  deposit = null;
  runError = "";
  // Solana and Tron: ask where a refund goes first (the deposit view's field), then come back here.
  if (scansIn(from.chainId) && !looksLike(from.chainId, refundOn.trim())) {
    render();
    return;
  }
  render();
  const origin = scansIn(from.chainId) ? { origin: refundOn.trim() } : {};
  const r = await call<{ address: string; requestId: string; wqieOut: string; wqieMin: string; usdIn: number | null }>("bridge_deposit", { from: { chainId: from.chainId, address: from.address }, amount: amountRaw, user: me.address, ...origin });
  if (!r.ok) {
    runError = r.error;
    render();
    return;
  }
  deposit = r.data;
  // The deposit address's own price: it can cost more than the wallet route (a Tron or Solana address is swept on
  // chain), so what's promised is what this address will deliver, not the route's figure.
  run = { id: newId(), user: me.address, from, amount: amountRaw, usd: r.data.usdIn, router: "relay", lane: "bsc", requestId: r.data.requestId, quotedQie: r.data.wqieOut, minQie: r.data.wqieMin, via: "deposit", sent: true, done: [] };
  save(run);
  store.set(`deposit:${run.id}`, JSON.stringify(deposit));
  render();
  await watchDeposit(run);
}

/** Watch a deposit address until Relay sees the money (up to an hour), then run on to the release. */
async function watchDeposit(mine: Run): Promise<void> {
  if (!mine.requestId) return;
  const sent = mine.from;
  try {
    const seen = deposit ? await depositSaw(mine.requestId, deposit.address, 60 * 60_000) : { requestId: mine.requestId, inTx: await relaySaw(mine.requestId, 60 * 60_000) };
    mine.requestId = seen.requestId;
    mine.sourceTx = seen.inTx;
  } catch (error) {
    if (run !== mine) return;
    runError = (error as Error).message;
    render();
    return;
  }
  if (run !== mine) return;
  save(mine);
  steps = [
    { id: "deposit", label: `Send ${formatUnits(BigInt(mine.amount), sent.decimals)} ${sent.symbol} on ${chainName(sent.chainId)}`, chainId: sent.chainId, who: "you", state: "done", tx: mine.sourceTx },
    ...laterSteps("bsc", "relay", 30),
  ];
  view = "run";
  await guarded(() => finish(mine));
}

// ── a transfer opened by bridge_status (or found again for this quote) ──
function stepsFrom(t: Transfer): StepView[] {
  const l = LANE[t.lane];
  const amount = num(t.from.amount, t.from.decimals);
  if (t.kind === "plan" && t.legs) {
    return t.legs.map((leg) => ({ id: leg.id, label: leg.label, chainId: leg.chainId, who: "wait" as const, state: (leg.state === "done" || leg.state === "landed" ? "done" : leg.state === "sent" ? "now" : "todo") as StepState, tx: leg.tx ?? undefined }));
  }
  const filled = t.state !== "started";
  const refunded = t.state === "refunded";
  return [
    { id: "deposit", label: `Send ${amount} ${t.from.symbol} on ${chainName(t.from.chainId)}`, chainId: t.from.chainId, who: "you", state: t.tx.source ? "done" : "now", tx: t.tx.source ?? undefined },
    { id: "fill", label: `${ROUTER[t.router]} moves it to ${l.name}`, chainId: l.chainId, who: "wait", state: refunded ? "refund" : filled ? "done" : "now", tx: t.tx.fill ?? t.tx.refund ?? undefined },
    { id: "cover", label: `Gas on ${l.name}`, chainId: l.chainId, who: "wait", state: t.tx.burn ? "skipped" : "todo" },
    { id: "burn", label: "Release your QIE", chainId: l.chainId, who: "you", state: t.tx.burn ? "done" : filled && !refunded ? "now" : "todo", tx: t.tx.burn ?? undefined, note: t.tx.burn ? undefined : `One signature on ${l.name}` },
    { id: "release", label: "QIE lands on QIE", chainId: QIE.id, who: "wait", state: t.state === "done" ? "done" : t.tx.burn ? "now" : "todo", tx: t.tx.release ?? undefined, note: t.releasedQie ? `${num(t.releasedQie, 18)} QIE arrived` : undefined },
  ];
}
function showTransfer(t: Transfer, at: string): void {
  transfer = t;
  page = at;
  steps = stepsFrom(t);
  view = "run";
  run = null;
  landed = t.state === "done" && t.kind === "lane" ? BigInt(t.releasedQie ?? t.quotedQie) : null;
  phase = t.state === "done" ? "done" : t.state === "refunded" ? "refunded" : t.state === "filled" || t.state === "partial" ? "waiting" : "running";
  render();
  if (phase === "running" && t.kind === "lane") watchOnly(t.id);
}
/** Follow a transfer someone else is signing (or that waits on the network), and stop where the person is needed. */
let watchSince = 0;
function watchOnly(id: string): void {
  clearTimeout(watchTimer);
  if (transfer?.id !== id || !watchSince) watchSince = Date.now();
  // An hour of quiet checks; after that the card stops and the transfer page (or asking again) picks it up.
  if (Date.now() - watchSince > 3_600_000) return;
  watchTimer = setTimeout(async () => {
    if (busy || transfer?.id !== id) return;
    const r = await call<{ transfer: Transfer }>("bridge_view", { id });
    if (r.ok && !busy) showTransfer(r.data.transfer, page);
    else if (!busy) watchOnly(id);
  }, 4_000);
}
function releaseNow(): void {
  const t = transfer;
  if (!t) return;
  const go = () => {
    view = "run";
    void guarded(() => carryOn(t));
  };
  if (!me) void connectWallet(go);
  else go();
}

// ── the picker ──
async function openPicker(side: "from" | "to"): Promise<void> {
  picking = side;
  pickQuery = "";
  searched = null;
  pickChain = null;
  view = "pick";
  render();
  if (!tokens) {
    const r = await call<Tokens>("bridge_tokens", {});
    if (r.ok) tokens = r.data;
    render();
  }
}
/** The QIE side is QIE's own list; the other side is every chain's popular tokens, then a search. */
function pickList(): Tok[] {
  if (!tokens) return [];
  const qieSide = (picking === "to") !== out();
  if (qieSide) return tokens.qie;
  const q = pickQuery.trim().toLowerCase();
  let list = searched ?? [...tokens.tokens, ...tokens.nonEvm];
  if (pickChain) list = list.filter((t) => t.chainId === pickChain);
  else list = list.filter((t) => t.chainId !== QIE.id);
  if (q && !searched) list = list.filter((t) => t.symbol.toLowerCase().includes(q) || t.name.toLowerCase().includes(q) || t.address.toLowerCase() === q);
  // What people bridge most comes first: the one picked now, each chain's own coin, then dollars, then the rest.
  const current = picking === "from" ? from : to;
  const rank = (t: Tok) => {
    if (current && t.chainId === current.chainId && t.address.toLowerCase() === current.address.toLowerCase()) return 0;
    if (t.symbol === chainOf(t.chainId)?.native) return 1;
    const i = FIRST.indexOf(t.symbol.toUpperCase());
    return i === -1 ? 99 : 2 + i;
  };
  return [...list].sort((a, b) => rank(a) - rank(b)).slice(0, 60);
}
function pickSearch(): void {
  clearTimeout(searchTimer);
  const q = pickQuery.trim();
  if (q.length < 2) {
    searched = null;
    render();
    return;
  }
  render();
  searchTimer = setTimeout(async () => {
    const seq = ++searchSeq;
    const r = await call<Tokens>("bridge_tokens", { query: q });
    if (seq !== searchSeq) return;
    searched = r.ok ? [...r.data.tokens, ...r.data.nonEvm.filter((t) => t.symbol.toLowerCase().includes(q.toLowerCase()))] : null;
    render();
  }, 350);
}
function pick(t: Tok): void {
  if (picking === "from") from = t;
  else to = t;
  view = "main";
  routeId = null;
  void requote();
}
function flip(): void {
  if (!from || !to) return;
  turns += 1;
  usdMode = false;
  const best = chosen();
  const was = from;
  from = to;
  to = was;
  if (best) amountText = num(best.qieOut, best.to.decimals).replace(/,/g, "");
  routeId = null;
  void requote();
}

// ── views ──
// Drawn with Todoku Bridge's own components and markup (features/card, routes, flow, picker), in its own theme and
// fonts (card.css), so the card in a chat is the bridge's card, not a look-alike.

const QIE_LOGO = QIE_FAMILY[0].logo;
const STATUS_DOT = { up: "bg-success-ink", partial: "bg-warning-foreground", down: "bg-destructive", checking: "bg-muted-foreground" } as const;
const STATUS_WORD = { up: "Live", partial: "Partly paused", down: "Down", checking: "Checking" } as const;

/** QIE's two lanes, from the price itself: both open is Live; one closed is Partly paused. */
function laneHealth(): keyof typeof STATUS_WORD {
  const l = quote?.lanes;
  if (!l) return "checking";
  const bsc = l.bsc.paused === null ? "down" : l.bsc.paused ? "partial" : "up";
  const eth = l.eth.inLeftQie === null ? "down" : Number(l.eth.inLeftQie) <= 0 ? "partial" : "up";
  return bsc === "up" && eth === "up" ? "up" : bsc === "down" && eth === "down" ? "down" : "partial";
}

const tokenOf = (t: Tok) => t as unknown as Token;
const chainInfo = (id: number) => findChain(id);
/** The card's own step states, in the bridge's step list's words. */
const since = new Map<string, number>();
function appSteps(): AppStep[] {
  return steps.map((s) => {
    if (s.state === "now" && !since.has(s.id)) since.set(s.id, Date.now());
    const state: AppStep["state"] =
      s.state === "todo" ? "preview" : s.state === "now" ? (s.who === "you" && !s.tx ? "active" : "progress") : s.state === "refund" ? "done" : s.state;
    return { id: s.id, label: s.label, chainId: s.chainId, who: s.who, state, tx: s.tx, note: s.note, etaSeconds: s.eta, startedAt: since.get(s.id) };
  });
}

function Qr({ value, label }: { value: string; label: string }) {
  const svgText = useMemo(() => renderSVG(value, { ecc: "M", border: 1 }), [value]);
  return (
    <div className="relative size-44 shrink-0 rounded-2xl bg-white p-2 [&_svg]:size-full" role="img" aria-label={label}>
      <div className="size-full" dangerouslySetInnerHTML={{ __html: svgText }} />
      <span className="absolute inset-0 m-auto size-9 rounded-[10px] bg-white p-1" dangerouslySetInnerHTML={{ __html: MARK }} />
    </div>
  );
}

function Shell({ children }: { children: ReactNode }) {
  return <div className="w-full rounded-[2.25rem] border border-border bg-card p-2 shadow-[0_24px_48px_-32px_rgba(22,22,23,0.25)]">{children}</div>;
}

function Head({ title = "Bridge", back }: { title?: string; back?: string }) {
  const health = laneHealth();
  return (
    <div className={cn("flex items-center justify-between py-1.5 pr-1.5", back ? "pl-1" : "pl-3.5")}>
      <div className="flex min-w-0 items-center gap-1">
        {back ? (
          <button type="button" data-act={back} aria-label="Back" className="flex size-9 items-center justify-center rounded-full text-muted-foreground hover:bg-secondary hover:text-foreground">
            <ChevronLeft aria-hidden className="size-5" />
          </button>
        ) : null}
        <h2 className="truncate text-[1.0625rem] font-medium">{title}</h2>
      </div>
      <div className="flex items-center gap-0.5">
        {!back && quote ? (
          <span className="flex h-8 items-center gap-2 rounded-full px-3 text-xs text-muted-foreground">
            <span className={cn("relative size-2 rounded-full", STATUS_DOT[health])}>
              {health === "up" ? <span className="absolute inset-0 animate-ping rounded-full bg-success-ink opacity-40 motion-reduce:hidden" /> : null}
            </span>
            {STATUS_WORD[health]}
          </span>
        ) : null}
        {me ? (
          <span className="flex h-8 items-center gap-1.5 rounded-full bg-secondary pl-1.5 pr-1 font-mono text-xs">
            {me.icon ? <img src={me.icon} alt="" className="size-5 rounded-md" /> : null}
            {shortAddress(me.address)}
            <button type="button" data-act="disconnect" aria-label="Disconnect the wallet" title="Disconnect" className="flex size-6 items-center justify-center rounded-full text-muted-foreground hover:bg-card hover:text-foreground">
              <X aria-hidden className="size-3.5" />
            </button>
          </span>
        ) : null}
      </div>
    </div>
  );
}

function Note({ tone = "info", children }: { tone?: "info" | "warn" | "error"; children: ReactNode }) {
  return (
    <p
      role={tone === "error" ? "alert" : "status"}
      className={cn(
        "flex items-start gap-2 rounded-[18px] px-4 py-3 text-sm",
        tone === "error" ? "bg-danger-surface text-destructive" : tone === "warn" ? "bg-warning text-warning-foreground" : "bg-card text-muted-foreground ring-1 ring-border",
      )}
    >
      {tone !== "info" ? <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" /> : null}
      <span>{children}</span>
    </p>
  );
}

/** One action under the card, as the bridge's own: the label, whether it can be pressed, and a line under the card. */
type Action = { label: string; act: string; disabled?: boolean; secondary?: { label: string; act: string }; note?: { tone: "info" | "warn" | "error"; text: string } };

function mainAction(best: Route | null, block: Condition | null): Action {
  if (!from || !to) return { label: "Pick a token", act: "pick-from" };
  const priced = Boolean(best && !block && !quoting && samePriced());
  const pricing = quoting || !samePriced();
  const away = elsewhere(best);
  if (!tools()) return { label: "Open in Todoku Bridge", act: "open-link" };
  if (away) return { label: "Finish in Todoku Bridge", act: "open-link", note: { tone: "info", text: away } };
  const chain = chainName(from.chainId);
  if (scansIn(from.chainId) && !out()) {
    return me
      ? { label: pricing ? "Pricing…" : `Send from any ${chain} wallet`, act: "deposit", disabled: !priced, note: { tone: "info", text: `Scan with your ${chain} wallet or send from an exchange. The QIE lands at ${shortAddress(me.address)}, which signs one release.` } }
      : { label: "Connect an EVM wallet", act: "connect", disabled: !best || Boolean(block), note: { tone: "info", text: `You’ll send the ${from.symbol} by scanning from any ${chain} wallet or exchange. An EVM wallet (MetaMask, Trust…) receives it and signs one release to get QIE.` } };
  }
  if (isTon(from.chainId) && !out()) {
    if (!ton) return { label: "Connect a TON wallet", act: "ton-connect", disabled: !best || Boolean(block), note: { tone: "info", text: `Tonkeeper, Telegram Wallet or MyTonWallet sends the ${from.symbol}.${me ? ` The QIE lands at ${shortAddress(me.address)}.` : " Then an EVM wallet (MetaMask, Trust…) receives it and signs one release to get QIE."}` } };
    if (!me) return { label: "Connect an EVM wallet", act: "connect", disabled: !best || Boolean(block), note: { tone: "info", text: "It receives WQIE on BNB Chain and signs one release to get QIE." } };
    const tonPriced = pricedTon === ton.raw;
    return { label: pricing || !tonPriced ? "Pricing…" : "Review", act: "review", disabled: !priced || !tonPriced };
  }
  if (!me) return { label: "Connect wallet", act: "connect", disabled: !best || Boolean(block) };
  const canDeposit = Boolean(best && !out() && isEvm(from.chainId) && to.chainId === QIE.id && to.symbol === "QIE");
  return { label: pricing ? "Pricing…" : "Review", act: "review", disabled: !priced, ...(canDeposit ? { secondary: { label: `Send ${from.symbol} from an exchange instead`, act: "deposit" } } : {}) };
}

function MainView() {
  if (!from || !to) return null;
  const best = chosen();
  const block = blocking(best);
  const routes = (quote?.routes ?? []).map((r) => reviveRoute(r as unknown as EngineRoute));
  const unavailable = (quote?.unavailable ?? []) as unknown as UnavailableRoute[];
  const engineBest = best ? reviveRoute(best as unknown as EngineRoute) : null;
  const out_ = engineBest ? outOf(engineBest) : 0;
  const fromChain = chainInfo(from.chainId);
  const toChain = chainInfo(to.chainId);
  const amountNow = Number(amountText) || 0;
  const usdEach = best?.usdIn && Number(formatUnits(BigInt(amountRaw || "0"), from.decimals)) > 0 ? best.usdIn / Number(formatUnits(BigInt(amountRaw), from.decimals)) : null;
  const warn = best?.conditions.filter((c) => !c.blocks) ?? [];
  const notes = [...(quote?.notices ?? []), ...warn.map((c) => c.copy)];
  const action = mainAction(best, block);
  const stale = quoting && Boolean(best);
  return (
    <div className="flex w-full flex-col gap-2">
      <Shell>
        <Head />
        <div className="rounded-[1.6rem] bg-secondary/70 p-4 transition-shadow focus-within:shadow-[inset_0_0_0_1.5px_var(--ring)]">
          <div className="flex items-center justify-between gap-3">
            <label htmlFor="pay-amount" className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
              You send
            </label>
          </div>
          <div className="mt-2 flex items-center gap-3">
            {usdMode ? <span className="-mr-2 font-display text-[2.6rem] font-semibold tracking-[-0.04em] text-muted-foreground">$</span> : null}
            <input
              id="pay-amount"
              inputMode="decimal"
              autoComplete="off"
              spellCheck={false}
              placeholder="0"
              value={usdMode ? usdText : amountText}
              onChange={(e) => typeAmount(e.target.value, usdEach)}
              className="w-full min-w-0 bg-transparent font-display text-[2.6rem] font-semibold tracking-[-0.04em] outline-none placeholder:text-muted-foreground/50"
            />
            <TokenButton token={tokenOf(from)} onPick={() => void openPicker("from")} />
          </div>
          <div className="mt-1 flex min-h-6 items-center justify-between gap-3 text-sm text-muted-foreground">
            {usdEach ? (
              <button
                type="button"
                onClick={() => toggleUnit(usdEach)}
                aria-label={usdMode ? `Enter the amount in ${from.symbol}` : "Enter the amount in dollars"}
                className="group -ml-1.5 inline-flex h-7 items-center gap-1.5 rounded-full px-1.5 font-mono text-sm transition-colors hover:bg-card hover:text-foreground"
              >
                {usdMode ? `${amountNow ? formatAmount(amountNow) : "0"} ${from.symbol}` : formatUsd(amountNow * usdEach) || "$0.00"}
                <ArrowDownUp aria-hidden className="size-3.5 transition-transform group-active:rotate-180" />
              </button>
            ) : (
              <span />
            )}
            <span className="truncate">{fromChain ? `on ${fromChain.name}` : ""}</span>
          </div>
        </div>

        <div className="relative z-10 -my-[1.15rem] flex justify-center">
          <button
            type="button"
            data-act="flip"
            aria-label="Swap direction"
            className="group flex size-11 items-center justify-center rounded-2xl border-[5px] border-card bg-secondary text-foreground transition-[background-color,transform] hover:bg-border active:scale-90"
          >
            <motion.span aria-hidden className="flex" animate={{ rotate: turns * 180 }} transition={{ type: "spring", stiffness: 320, damping: 20 }}>
              <ArrowUpDown className="size-5 transition-transform duration-300 group-hover:rotate-180" />
            </motion.span>
          </button>
        </div>

        <div className="rounded-[1.6rem] bg-secondary/70 p-4">
          <div className="flex items-center justify-between gap-3">
            <span className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">You get</span>
          </div>
          <div className="mt-2 flex items-center gap-3">
            <div className={cn("min-w-0 flex-1 transition-opacity", stale && "opacity-55")} aria-live="polite">
              {engineBest ? (
                <NumberFlow value={out_} format={{ maximumFractionDigits: out_ < 1 ? 6 : 4, minimumFractionDigits: 0 }} className="block truncate font-display text-[2.6rem] font-semibold leading-[1.2] tracking-[-0.04em]" />
              ) : quoting ? (
                <Skeleton className="my-2 h-10 w-40 rounded-xl" />
              ) : (
                <span className="block font-display text-[2.6rem] font-semibold leading-[1.2] tracking-[-0.04em] text-muted-foreground/50">0</span>
              )}
            </div>
            <TokenButton token={tokenOf(to)} onPick={() => void openPicker("to")} />
          </div>
          <div className="mt-1 flex min-h-6 items-center justify-between gap-3 text-sm text-muted-foreground">
            <span className="font-mono text-sm">{best?.usdOut ? formatUsd(best.usdOut) : ""}</span>
            <span className="truncate">{to.chainId === QIE.id && to.symbol === "QIE" ? "on QIE · pays gas there" : `on ${toChain?.name ?? chainName(to.chainId)}`}</span>
          </div>
        </div>

        {notes.map((n) => (
          <div key={n} role="status" className="mx-1 mt-3 flex items-start gap-2.5 rounded-[18px] bg-butter/70 px-3.5 py-3 text-sm text-foreground">
            <Info aria-hidden className="mt-0.5 size-4 shrink-0" />
            <span className="min-w-0 flex-1">{n}</span>
          </div>
        ))}
        {block ? (
          <div role="status" className="mx-1 mt-3 flex items-start gap-2.5 rounded-[18px] bg-butter/70 px-3.5 py-3 text-sm text-foreground">
            <Info aria-hidden className="mt-0.5 size-4 shrink-0" />
            <span className="min-w-0 flex-1">{block.copy}</span>
            {block.fix?.amount ? (
              <button type="button" data-act="fix" data-amount={block.fix.amount} className="-my-1 h-8 shrink-0 rounded-full bg-card px-3 text-xs font-semibold ring-1 ring-border hover:bg-secondary">
                {block.fix.label}
              </button>
            ) : null}
          </div>
        ) : null}

        <div className="px-1 pt-3">
          <RouteList
            routes={routes}
            unavailable={unavailable}
            selectedId={best?.id}
            onSelect={(id) => {
              routeId = id;
              render();
            }}
            look={{ amountOf: outOf, symbol: to.symbol, extraSignatures: 0 }}
            fromSymbol={from.symbol}
            onUseAmount={(amount) => {
              amountText = amount;
              usdMode = false;
              void requote();
            }}
            asking={quoting && !routes.length}
            askingLabel={out() ? "Asking QIE's bridge and Relay…" : "Asking Relay and QIE's bridge…"}
            updating={stale}
          />
        </div>

        {isTon(from.chainId) && ton ? (
          <div className="mx-1 mt-3 flex items-center justify-between gap-2 rounded-[18px] bg-secondary/60 px-3.5 py-2.5 text-sm">
            <span className="truncate">
              <span className="text-muted-foreground">Sends from</span> {ton.name}
            </span>
            <button type="button" data-act="ton-disconnect" aria-label="Disconnect the TON wallet" className="flex size-7 items-center justify-center rounded-full text-muted-foreground hover:bg-card hover:text-foreground">
              <X aria-hidden className="size-4" />
            </button>
          </div>
        ) : null}

        <div className="space-y-2 p-1 pt-3">
          <Button data-act={action.act} className="h-14 w-full rounded-[1.4rem] text-base" disabled={action.disabled}>
            <span className="truncate">{action.label}</span>
          </Button>
          {action.secondary ? (
            <Button data-act={action.secondary.act} variant="outline" className="h-12 w-full rounded-[1.4rem] bg-card">
              <QrCode aria-hidden className="size-4" />
              <span className="truncate">{action.secondary.label}</span>
            </Button>
          ) : null}
        </div>
      </Shell>
      {quoteError ? <Note tone="error">{quoteError}</Note> : action.note ? <Note tone={action.note.tone}>{action.note.text}</Note> : null}
    </div>
  );
}

function PickView() {
  const qieSide = (picking === "to") !== out();
  const list = pickList();
  const current = picking === "from" ? from : to;
  const chains = PICK_ORDER.map((k) => config.chains.find((c) => c.key === k)).filter((c): c is Chain => Boolean(c));
  return (
    <Shell>
      <Head title={picking === "to" ? "Select what you get" : "Select a token"} back="back-main" />
      <div className="flex flex-col gap-3 p-2">
        {qieSide ? (
          <p className="px-2 text-sm text-muted-foreground">On QIE the bridge takes and delivers these.</p>
        ) : (
          <>
            <label className="relative block min-w-0">
              <span className="sr-only">Search tokens</span>
              <Search aria-hidden className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input autoFocus value={pickQuery} onChange={(e) => typeSearch(e.target.value)} placeholder="Search tokens or paste an address" className="h-12 rounded-full pl-10" />
            </label>
            <div role="toolbar" aria-label="Network" className="flex flex-wrap gap-1.5">
              <button type="button" data-act="chain" data-id="" aria-pressed={pickChain === null} className={cn("inline-flex h-9 items-center rounded-full px-3 text-sm font-medium", pickChain === null ? "bg-foreground text-background" : "bg-secondary hover:bg-border")}>
                All
              </button>
              {chains.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  data-act="chain"
                  data-id={c.id}
                  aria-pressed={pickChain === c.id}
                  className={cn("inline-flex h-9 items-center gap-1.5 rounded-full pl-1.5 pr-3 text-sm font-medium", pickChain === c.id ? "bg-foreground text-background" : "bg-secondary hover:bg-border")}
                >
                  <img src={assetUrl(chainInfo(c.id)?.logo ?? c.logo)} alt="" className="size-6 rounded-md" />
                  {c.name}
                </button>
              ))}
            </div>
          </>
        )}
        <div className="-mx-1 max-h-[26rem] overflow-y-auto px-1">
          {!tokens ? (
            <div className="flex flex-col gap-2">
              {[0, 1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-16 w-full rounded-2xl" />
              ))}
            </div>
          ) : list.length ? (
            list.map((t) => (
              <TokenRow
                key={`${t.chainId}:${t.address}`}
                token={tokenOf(t)}
                selected={Boolean(current && current.chainId === t.chainId && current.address.toLowerCase() === t.address.toLowerCase())}
                onClick={() => pick(t)}
              />
            ))
          ) : (
            <p className="px-2 py-6 text-center text-sm text-muted-foreground">Nothing by that name. Try a token address.</p>
          )}
        </div>
      </div>
    </Shell>
  );
}

function Waiting({ error, label }: { error: string; label: string }) {
  return error ? (
    <p className="text-center text-sm text-destructive" role="alert">
      {error}
    </p>
  ) : (
    <p className="flex items-center justify-center gap-2 text-center font-mono text-xs text-muted-foreground">
      <span aria-hidden className="size-1.5 animate-pulse rounded-full bg-live" />
      {label}
    </p>
  );
}

function CopyButton({ act, what, label, disabled }: { act: string; what: string; label: string; disabled?: boolean }) {
  return (
    <button type="button" data-act={act} disabled={disabled} className="inline-flex h-9 items-center gap-1.5 rounded-full bg-card px-3 text-sm font-semibold ring-1 ring-border hover:bg-secondary disabled:opacity-50">
      {copied === what ? <Check aria-hidden className="size-4" /> : <Copy aria-hidden className="size-4" />}
      {copied === what ? "Copied" : label}
    </button>
  );
}

function ConnectView() {
  return (
    <Shell>
      <Head title="Connect your wallet" back="back-main" />
      <div className="flex flex-col items-center gap-4 p-3">
        <p className="text-center text-sm text-muted-foreground">Scan with MetaMask, Trust, Rainbow or any WalletConnect wallet on your phone. You approve every step in it.</p>
        <span className="flex items-center gap-1.5">
          {WALLETS.map((w) => (
            <img key={w} src={`${config.origin}/wallets/${w}.svg`} alt="" className="size-7 rounded-lg" />
          ))}
        </span>
        {wcUri ? (
          <Qr value={wcUri} label="Scan to connect your wallet" />
        ) : connectError ? (
          <Button variant="secondary" data-act="connect" className="h-12 rounded-full px-5">
            New code
          </Button>
        ) : (
          <Skeleton className="size-44 rounded-2xl" />
        )}
        <CopyButton act="copy-uri" what="uri" label="Copy link" disabled={!wcUri} />
        <Waiting error={connectError} label="Waiting for your wallet" />
      </div>
    </Shell>
  );
}

function TonView() {
  const tab = (id: TonApp, label: string) => (
    <button key={id} type="button" data-act="ton-app" data-app={id} aria-pressed={tonApp === id} className={cn("inline-flex h-9 items-center rounded-full px-3 text-sm font-medium", tonApp === id ? "bg-foreground text-background" : "bg-secondary hover:bg-border")}>
      {label}
    </button>
  );
  return (
    <Shell>
      <Head title="Connect your TON wallet" back="back-main" />
      <div className="flex flex-col items-center gap-4 p-3">
        <p className="text-center text-sm text-muted-foreground">
          {tonApp === "any" ? "Open your TON wallet’s own scanner (MyTonWallet, Tonhub…) and scan." : "Scan with your phone’s camera: it opens the wallet. Approve the connection there."}
        </p>
        <span className="flex flex-wrap justify-center gap-1.5">{[tab("tonkeeper", "Tonkeeper"), tab("telegram", "Telegram Wallet"), tab("any", "Other")]}</span>
        {tonLink ? (
          <Qr value={tonLink} label="Scan to connect your TON wallet" />
        ) : tonError ? (
          <Button variant="secondary" data-act="ton-connect" className="h-12 rounded-full px-5">
            New code
          </Button>
        ) : (
          <Skeleton className="size-44 rounded-2xl" />
        )}
        <CopyButton act="copy-ton" what="ton" label="Copy link" disabled={!tonLink} />
        <Waiting error={tonError} label="Waiting for your TON wallet" />
      </div>
    </Shell>
  );
}

function ReviewView() {
  const best = chosen();
  if (!best || !from || !to || !me) return <MainView />;
  const r = reviveRoute(best as unknown as EngineRoute);
  const plan = r.kind === "plan";
  const feesUsd = r.costs.reduce((s, c) => s + c.usd, 0);
  const lane = LANE[r.lane];
  const viaName = chainInfo(r.viaChainId)?.name ?? lane.name;
  const tonSource = isTon(from.chainId);
  const sourceSigs = tonSource ? r.steps.filter((st) => st.chainId === from!.chainId).length || 1 : 0;
  return (
    <Shell>
      <Head title="Review" back="back-main" />
      <div className="flex flex-col gap-4 p-2">
        <div className="flex flex-col gap-3 rounded-[22px] bg-secondary/60 p-4">
          <Amount label="You send" value={formatAmount(Number(formatUnits(BigInt(amountRaw), from.decimals)))} symbol={from.symbol} logo={from.logo} chainId={from.chainId} />
          <Amount
            label="You get"
            value={formatAmount(outOf(r))}
            symbol={plan ? to.symbol : "QIE"}
            logo={plan ? to.logo : QIE_LOGO}
            chainId={plan ? to.chainId : QIE.id}
            sub={plan ? `${to.name} on ${chainName(to.chainId)}` : "Native QIE on QIE · pays gas there"}
          />
        </div>
        <div className="divide-y divide-border px-1">
          <Row label="Route">
            <span className="inline-flex items-center gap-2 whitespace-nowrap">
              <RouteLegs route={r} size={20} /> via {viaName} · {routeDuration(r.etaSeconds)}
            </span>
          </Row>
          <Row label="Signatures">{tonSource ? `${sourceSigs} in ${ton?.name ?? "your TON wallet"} · ${r.signatures - sourceSigs} in ${me.name}` : `${r.signatures} in ${me.name}`}</Row>
          {r.gas.map((g) => (
            <Row key={g.chainId} label={`Gas on ${chainName(g.chainId)}`}>
              <span className={g.how === "gasless" || g.how === "cover" ? "font-medium text-foreground" : undefined}>{gasWords(g)}</span>
            </Row>
          ))}
          <Row label="At least">
            {formatAmount(Number(formatUnits(r.qieOutMin, plan ? to.decimals : 18)))} {plan ? to.symbol : "QIE"} · Auto slippage
          </Row>
          <Row label="Fees">{formatUsd(feesUsd) || "$0"}</Row>
          <Row label="To">
            {shortAddress(me.address)} on {chainName(plan ? to.chainId : QIE.id)}
          </Row>
          <Row label="If it stops">
            <span className="block max-w-64 text-muted-foreground">{ifItStops(r, tokenOf(from))}</span>
          </Row>
        </div>
        {quoteError ? <Note tone="error">{quoteError}</Note> : null}
        <Button data-act="sign" className="h-14 rounded-[22px] text-base" disabled={quoting || Boolean(blocking(best)) || !samePriced()}>
          {quoting ? "Checking the price…" : "Start"}
        </Button>
      </div>
    </Shell>
  );
}

function DepositView() {
  if (!from) return null;
  const amount = formatUnits(BigInt(amountRaw), from.decimals);
  const chain = chainInfo(from.chainId);
  const asksRefund = !deposit && scansIn(from.chainId) && !runError.startsWith("Deposit addresses") && (!looksLike(from.chainId, refundOn.trim()) || Boolean(runError));
  return (
    <Shell>
      <Head title="Send from an exchange or another wallet" back="back-main" />
      <div className="flex flex-col gap-4 p-2">
        <div className="flex items-center gap-3 rounded-[22px] bg-secondary/60 p-4">
          <TokenLogo logo={from.logo} symbol={from.symbol} chain={chain} size={34} />
          <div className="min-w-0 flex-1">
            <p className="font-display text-xl font-semibold tracking-[-0.03em]">
              {amount} {from.symbol}
            </p>
            <p className="text-sm text-muted-foreground">on {chain?.name ?? chainName(from.chainId)}, from any wallet or exchange</p>
          </div>
          <CopyButton act="copy-amount" what="amount" label="Amount" />
        </div>

        {asksRefund ? (
          <>
            <label className="flex flex-col gap-1.5 text-sm font-medium">
              Your {chainName(from.chainId)} address, in case it comes back
              <Input value={refundOn} onChange={(e) => typeRefund(e.target.value)} autoComplete="off" spellCheck={false} placeholder={chain?.kind === "svm" ? "Solana address" : "T…"} className="h-12 rounded-2xl font-mono" />
            </label>
            <p className="px-1 text-sm text-muted-foreground">If Relay can’t fill it, your {from.symbol} goes back there, not to an exchange that may not credit it.</p>
            {runError ? <Note tone="error">{runError}</Note> : null}
            <Button data-act="deposit-go" className="h-14 rounded-[22px] text-base">
              Get the deposit address
            </Button>
          </>
        ) : runError && !deposit ? (
          <Note tone="error">{runError}</Note>
        ) : (
          <>
            <div className="flex items-center gap-4">
              {deposit ? <Qr value={depositQr(deposit.address)} label="QR code of the deposit address" /> : <Skeleton className="size-44 shrink-0 rounded-2xl" />}
              <div className="flex min-w-0 flex-1 flex-col gap-2">
                <span className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">Deposit address</span>
                {deposit ? <span className="break-all font-mono text-sm">{deposit.address}</span> : <Skeleton className="h-10 w-full rounded-lg" />}
                <CopyButton act="copy-address" what="address" label="Copy address" disabled={!deposit} />
              </div>
            </div>
            <p className="flex items-start gap-2 rounded-[18px] bg-warning px-4 py-3 text-sm text-warning-foreground">
              <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
              Only {from.symbol} on {chain?.name ?? chainName(from.chainId)}. Another network or token can be lost.
            </p>
            {deposit ? (
              <p className="px-1 text-sm text-muted-foreground">
                About {formatAmount(Number(formatUnits(BigInt(run?.quotedQie ?? deposit.wqieOut), 18)))} QIE lands at {me ? shortAddress(me.address) : "your wallet"} on BNB Chain as WQIE, and you sign the release there to get QIE.
              </p>
            ) : null}
            {deposit ? <Waiting error={runError} label={`Watching for your ${from.symbol}`} /> : null}
          </>
        )}
      </div>
    </Shell>
  );
}

function RunView() {
  const t = transfer;
  const app_ = appSteps();
  const done = app_.filter((s) => s.state === "done" || s.state === "skipped").length;
  const fromSym = t?.from.symbol ?? run?.from.symbol ?? "";
  const fromChainId = t?.from.chainId ?? run?.from.chainId ?? QIE.id;
  const fromAmount = t ? num(t.from.amount, t.from.decimals) : run ? num(run.amount, run.from.decimals) : "";
  const fromLogo = run?.from.logo ?? (from && from.symbol === fromSym ? from.logo : undefined);
  const outSym = t?.kind === "plan" && t.to ? t.to.symbol : "QIE";
  const outDec = t?.kind === "plan" && t.to ? t.to.decimals : 18;
  const got = landed !== null ? num(landed, 18) : t ? num(t.quotedQie, outDec) : run ? num(run.quotedQie, 18) : "";
  const where = whereItStands(app_, (phase === "waiting" ? "running" : phase) as AppPhase, Boolean(t));
  const title = phase === "done" ? `${outSym} arrived` : phase === "refunded" ? "Refunded" : phase === "failed" ? "Stopped" : phase === "waiting" ? "Waiting for your release" : "Bridging to QIE";
  return (
    <Shell>
      <div className="flex flex-col gap-4 p-3">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-display text-2xl font-semibold tracking-[-0.04em]">{title}</h2>
          <span className={cn("inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full px-3 font-mono text-xs", phase === "done" ? "bg-mint text-success-ink" : phase === "failed" ? "bg-warning text-warning-foreground" : phase === "refunded" ? "bg-sky" : "bg-secondary")}>
            {phase === "running" ? <span aria-hidden className="size-1.5 animate-pulse rounded-full bg-live" /> : null}
            {phase === "done" ? <Check aria-hidden className="size-3" /> : null}
            {done}/{app_.length}
          </span>
        </div>

        <div className="flex items-center gap-2 rounded-[18px] bg-secondary/60 px-3 py-2.5">
          <TokenLogo logo={fromLogo} symbol={fromSym} chain={chainInfo(fromChainId)} size={28} />
          <span className="truncate font-display text-lg font-semibold tracking-[-0.03em] tabular-nums">
            {fromAmount} <span className="text-muted-foreground">{fromSym}</span>
          </span>
          <ArrowRight aria-hidden className="mx-1 size-4 shrink-0 text-muted-foreground" />
          <TokenLogo logo={QIE_LOGO} symbol={outSym} chain={chainInfo(QIE.id)} size={28} />
          <span className="truncate font-display text-lg font-semibold tracking-[-0.03em] tabular-nums">
            {phase === "done" ? "" : "≈ "}
            {got} <span className="text-muted-foreground">{outSym}</span>
          </span>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-1 text-sm">
          <span className="text-muted-foreground">{where.line}</span>
          {phase === "running" ? (
            <span className={cn("inline-flex items-center gap-1 font-medium", where.safeToClose ? "text-success-ink" : "text-foreground")}>
              {where.safeToClose ? <ShieldCheck aria-hidden className="size-4" /> : null}
              {where.safeToClose ? "Safe to close this chat" : "Keep this chat open"}
            </span>
          ) : null}
        </div>

        <StepList steps={app_} walletName={me?.name ?? "your wallet"} walletIcon={me?.icon ?? undefined} />

        {phase === "failed" ? (
          <>
            {runError ? <Note tone="error">{runError}</Note> : null}
            <div className="grid grid-cols-2 gap-2">
              <Button data-act="retry" className="h-14 rounded-[22px] text-base">
                Try again
              </Button>
              <Button data-act="again" variant="secondary" className="h-14 rounded-[22px] text-base">
                Start over
              </Button>
            </div>
          </>
        ) : null}
        {phase === "waiting" && t?.kind === "lane" ? (
          <>
            <Button data-act="release" className="h-14 rounded-[22px] text-base">
              {me ? "Release your QIE" : "Connect wallet to release"}
            </Button>
            <p className="px-1 text-sm text-muted-foreground">Only the wallet that sent it ({shortAddress(t.user)}) can release it.</p>
          </>
        ) : null}
        {phase === "done" ? (
          <div className="grid grid-cols-2 gap-2">
            <Button data-act="todoku" className="h-14 rounded-[22px] text-base">
              Pay a bill
            </Button>
            <Button data-act="again" variant="secondary" className="h-14 rounded-[22px] text-base">
              Bridge again
            </Button>
          </div>
        ) : null}
        {phase === "refunded" ? (
          <Button data-act="again" variant="secondary" className="h-14 rounded-[22px] text-base">
            Start over
          </Button>
        ) : null}
        {t?.kind === "plan" && phase !== "done" ? (
          <Button data-act="page" variant="secondary" className="h-14 rounded-[22px] text-base">
            Continue on Todoku Bridge
          </Button>
        ) : null}

        {page ? (
          <div className="flex items-center justify-between gap-3 border-t border-border pt-3 font-mono text-xs text-muted-foreground">
            <Button data-act="page" variant="outline" size="sm" className="min-w-0 bg-card font-mono text-xs">
              <span className="truncate">/t/{t?.id ?? run?.id}</span>
              <ArrowUpRight aria-hidden className="size-3.5" />
            </Button>
            <CopyButton act="copy-page" what="page" label="Copy link" />
          </div>
        ) : null}
      </div>
    </Shell>
  );
}

function LoadingView() {
  return (
    <Shell>
      <Head />
      <div className="flex flex-col gap-2 p-0">
        <Skeleton className="h-[8.5rem] w-full rounded-[1.6rem]" />
        <Skeleton className="h-[8.5rem] w-full rounded-[1.6rem]" />
        <Skeleton className="mt-2 h-16 w-full rounded-[20px]" />
        <Skeleton className="mt-1 h-14 w-full rounded-[1.4rem]" />
      </div>
    </Shell>
  );
}

function CardView() {
  if (failure) {
    return (
      <div className="flex w-full flex-col gap-2">
        <Shell>
          <Head />
          <div className="p-2">
            <Note tone="error">{failure}</Note>
          </div>
        </Shell>
      </div>
    );
  }
  if (view === "loading") return <LoadingView />;
  if (view === "pick") return <PickView />;
  if (view === "connect") return <ConnectView />;
  if (view === "ton") return <TonView />;
  if (view === "review") return <ReviewView />;
  if (view === "deposit") return <DepositView />;
  if (view === "run") return <RunView />;
  return <MainView />;
}

const reactRoot = createRoot(root);
function render(): void {
  reactRoot.render(<CardView />);
}

function showError(message: string): void {
  failure = message;
  render();
}

// ── typing ──
/** The amount as typed: in the token, or in dollars (converted at the last price). */
function typeAmount(value: string, usdEach: number | null): void {
  const clean = value.replace(/,/g, ".").replace(/[^\d.]/g, "");
  if (usdMode && usdEach) {
    usdText = clean;
    const n = Number(clean);
    amountText = n > 0 && from ? (n / usdEach).toFixed(Math.min(from.decimals, 8)).replace(/\.?0+$/, "") : "";
  } else amountText = clean;
  render();
  scheduleQuote();
}
function toggleUnit(usdEach: number): void {
  if (!usdMode) usdText = (Number(amountText) * usdEach).toFixed(2).replace(/\.00$/, "");
  usdMode = !usdMode;
  render();
}
function typeSearch(value: string): void {
  pickQuery = value;
  pickSearch();
}
function typeRefund(value: string): void {
  refundOn = value.trim();
  render();
}

async function connectTon(): Promise<void> {
  view = "ton";
  tonLink = "";
  tonError = "";
  render();
  try {
    const t = await loadTon();
    const account = await t.connect(
      config.origin,
      tonApp,
      (link) => {
        tonLink = link;
        render();
      },
      tonGone,
    );
    ton = account;
    tellModel(`The person connected the TON wallet ${account.name} in the Todoku Bridge card.`);
    if (view === "ton") view = "main";
    await requote();
  } catch (error) {
    if (view !== "ton") return;
    tonLink = "";
    tonError = /reject|declin|cancel/i.test(String((error as Error)?.message ?? "")) ? "You declined the connection in your wallet." : "Your TON wallet didn’t connect. Try a new code.";
    render();
  }
}
function tonGone(): void {
  ton = null;
  pricedTon = null;
  render();
}

/** What the QR carries: Solana Pay's transfer request (amount and token, read by Solana wallets), else the address. */
function depositQr(address: string): string {
  if (!from || chainOf(from.chainId)?.kind !== "svm") return address;
  const amount = formatUnits(BigInt(amountRaw), from.decimals);
  return `solana:${address}?amount=${amount}${NON_EVM_NATIVE.includes(from.address) ? "" : `&spl-token=${from.address}`}`;
}

async function copy(text: string, what: string): Promise<void> {
  await navigator.clipboard.writeText(text).catch(() => {});
  copied = what;
  render();
  setTimeout(() => {
    copied = "";
    render();
  }, 1_500);
}

// ── events ──
root.addEventListener("click", (event) => {
  // Links in the card (a step's transaction) open through the chat app, which may not allow a plain link.
  const anchor = (event.target as HTMLElement).closest<HTMLAnchorElement>("a[href^='http']");
  if (anchor) {
    event.preventDefault();
    return void open(anchor.href);
  }
  const el = (event.target as HTMLElement).closest<HTMLElement>("[data-act]");
  if (!el || (el as HTMLButtonElement).disabled) return;
  const act = el.dataset.act;
  if (act === "tx") event.preventDefault();
  switch (act) {
    case "pick-from":
      return void openPicker("from");
    case "pick-to":
      return void openPicker("to");
    case "flip":
      return flip();
    case "route":
      routeId = el.dataset.id ?? null;
      return render();
    case "more":
      allRoutes = !allRoutes;
      return render();
    case "fix":
      amountText = el.dataset.amount ?? amountText;
      return void requote();
    case "back-main":
      if (view === "connect") afterConnect = null;
      if (view === "deposit") run = null;
      view = "main";
      return render();
    case "connect":
      return void connectWallet();
    case "disconnect":
      void loadWallet().then((w) => w.disconnect());
      me = null;
      return void requote();
    case "review":
      view = "review";
      render();
      if (Date.now() - quotedAt > FRESH_MS) void requote();
      return;
    case "sign":
      return void startRun();
    case "deposit":
      return void startDeposit();
    case "ton-connect":
      return void connectTon();
    case "ton-app":
      tonApp = (el.dataset.app as TonApp) ?? "tonkeeper";
      return void connectTon();
    case "copy-ton":
      return void copy(tonLink, "ton");
    case "ton-disconnect":
      void loadTon().then((t) => t.disconnect());
      tonGone();
      return void requote();
    case "deposit-go": {
      if (!from) return;
      const typed = refundOn.trim();
      if (!looksLike(from.chainId, typed)) {
        runError = `That doesn’t look like a ${chainName(from.chainId)} address.`;
        return render();
      }
      runError = "";
      return void startDeposit();
    }
    case "retry":
      return retry();
    case "release":
      return releaseNow();
    case "again":
      phase = "idle";
      steps = [];
      transfer = null;
      run = null;
      landed = null;
      view = from && to ? "main" : "loading";
      return void requote();
    case "todoku":
      return void open(`${config.todokuUrl}/app`);
    case "page":
      return void open(page);
    case "tx":
      return void open(el.dataset.url ?? "");
    case "open-link":
      return void open(link || config.origin);
    case "copy-uri":
      return void copy(wcUri, "uri");
    case "copy-page":
      return void copy(page, "page");
    case "copy-address":
      return void copy(deposit?.address ?? "", "address");
    case "copy-amount":
      return void copy(from ? formatUnits(BigInt(amountRaw), from.decimals) : "", "amount");
    case "chain":
      pickChain = el.dataset.id ? Number(el.dataset.id) : null;
      return render();
    case "pick": {
      const t = pickList()[Number(el.dataset.i)];
      if (t) pick(t);
      return;
    }
  }
});
root.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && view !== "main" && view !== "run" && view !== "loading") {
    view = "main";
    render();
  }
});
// A logo that doesn't load leaves its space, not a broken image.
document.addEventListener("error", (event) => {
  if (event.target instanceof HTMLImageElement) event.target.style.visibility = "hidden";
}, true);

// ── host ──
async function show(data: unknown): Promise<void> {
  failure = "";
  const value = data as QuoteCard | TrackCard | null;
  if (value?.mode === "track") return showTransfer(value.transfer, value.page);
  if (value?.mode !== "quote") return showError("Nothing to show for this one.");
  applyQuote(value);
  // This quote already started a transfer in this chat app: show where it stands instead of the price.
  const id = store.get(`quote:${value.quote.quotedAt}`);
  if (id && tools()) {
    const r = await call<{ transfer: Transfer }>("bridge_view", { id });
    if (r.ok) return showTransfer(r.data.transfer, `${config.origin}/t/${id}`);
    // Not recorded yet: a deposit address still waiting for the money comes back as it was.
    const saved = store.get(`run:${id}`);
    const address = store.get(`deposit:${id}`);
    if (saved && address) {
      run = JSON.parse(saved) as Run;
      deposit = JSON.parse(address);
      if (run.via === "deposit" && !run.sourceTx) {
        view = "deposit";
        render();
        void watchDeposit(run);
        return;
      }
    }
  }
  view = "main";
  render();
}

app.ontoolinput = () => {
  if (view === "loading") render();
};
app.ontoolresult = (result) => {
  answered = true;
  if (result.isError) return showError(textOf(result as never));
  void show(result.structuredContent);
};
app.onhostcontextchanged = (context) => {
  // The bridge's dark mode is a class on the page; its own fonts and colours stay (they are the bridge's look).
  if (context.theme) {
    applyDocumentTheme(context.theme);
    document.documentElement.classList.toggle("dark", context.theme === "dark");
  }
};
app.onteardown = async () => {
  clearTimeout(quoteTimer);
  clearTimeout(searchTimer);
  clearTimeout(watchTimer);
  return {};
};

render();
await app.connect();
const context = app.getHostContext();
if (context) app.onhostcontextchanged?.(context);
// A TON Connect session this sandbox already has (a TON source picked before) comes back the same way.
try {
  if (Object.keys(localStorage).some((k) => k.startsWith("ton-connect"))) {
    ton = await (await loadTon()).restore(config.origin, tonGone);
  }
} catch {
  // No storage: connect fresh.
}
// A WalletConnect session this chat app's sandbox already has comes back without a new code.
try {
  if (Object.keys(localStorage).some((k) => k.startsWith("wc@2"))) {
    me = await (await loadWallet()).restore(config, walletGone);
    if (me && (view as View) === "main") void requote();
  }
} catch {
  // No storage in this chat app: connect fresh each time.
}
if (!answered) render();
