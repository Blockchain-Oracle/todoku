/**
 * The Todoku Bridge card, drawn in the chat by apps that show MCP Apps (bridge_quote and bridge_status open it).
 * The person changes the tokens or the amount, picks a route, connects their own wallet by QR and signs each step;
 * the card follows the transfer until the QIE lands. Every read and record goes through the bridge's own tools
 * (callServerTool), so the card holds no key and reads no chain itself. Sources whose wallets can't connect inside a
 * chat (Solana, Tron, TON) and multi-leg routes finish on Todoku Bridge's own page, opened with the amount filled in.
 */
import { App, applyDocumentTheme, applyHostFonts, applyHostStyleVariables } from "@modelcontextprotocol/ext-apps";
import { renderSVG } from "uqr";
import { formatUnits, type Hex, parseUnits } from "viem";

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
type Quote = { routes: Route[]; unavailable: { id: string; label: string; copy: string; minAmount: string | null }[]; notices: string[]; quotedAt: number };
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
let qrFor = "";
let qrHtml = "";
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
let busy = false;
let painted = false;
let answered = false;
let quoteTimer: ReturnType<typeof setTimeout> | undefined;
let searchTimer: ReturnType<typeof setTimeout> | undefined;
let watchTimer: ReturnType<typeof setTimeout> | undefined;

// ── small helpers ──
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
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
const short = (a: string) => (a.length > 14 ? `${a.slice(0, 6)}…${a.slice(-4)}` : a);
const txUrl = (chainId: number, hash: string) => {
  const c = chainOf(chainId);
  return c ? `${c.explorer}${c.txPath}${hash}` : "";
};
function num(raw: string | bigint, decimals: number): string {
  const n = Number(formatUnits(BigInt(raw), decimals));
  if (n === 0) return "0";
  return n.toLocaleString("en-US", { maximumFractionDigits: n < 1 ? 6 : n < 1000 ? 4 : 2 });
}
const usd = (n: number | null | undefined) => (n === null || n === undefined ? "" : `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
function duration(seconds: number): string {
  if (seconds < 90) return `${Math.max(1, Math.round(seconds))} s`;
  if (seconds < 5_400) return `${Math.round(seconds / 60)} min`;
  return `${Math.round(seconds / 3_600)} h`;
}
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
const svg = (d: string, size = 14, width = 2.4) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const CHEV = `<span class="chev">${svg('<path d="M6 9l6 6 6-6"/>')}</span>`;
const BACK = svg('<path d="M15 18l-6-6 6-6"/>', 16);
const FLIP = svg('<path d="M7 4v16M7 20l-3-3M7 20l3-3M17 20V4M17 4l-3 3M17 4l3 3"/>', 16, 2);
const CHECK = svg('<path d="M5 12.5l4.5 4.5L19 7.5"/>', 13, 3);
const CROSS = svg('<path d="M6 6l12 12M18 6L6 18"/>', 11, 2.6);
const COPY = svg('<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/>', 15, 2);
const OPEN = svg('<path d="M14 4h6v6M20 4l-9 9M19 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h5"/>', 15, 2);

/** QIE's own logos are paths on the bridge's site; the card runs on the chat app's origin. */
const asset = (url: string) => (url.startsWith("/") ? `${config.origin}${url}` : url);
function tokIcon(t: Tok): string {
  const c = chainOf(t.chainId);
  return `<span class="tok${t.wrapped ? " wrapped" : ""}">${t.logo ? `<img class="t" src="${esc(asset(t.logo))}" alt="">` : '<span class="t"></span>'}${c ? `<img class="c" src="${esc(asset(c.logo))}" alt="">` : ""}</span>`;
}
function qr(value: string, label: string): string {
  if (qrFor !== value) {
    qrFor = value;
    qrHtml = renderSVG(value, { ecc: "M", border: 0, whiteColor: "#ffffff", blackColor: "#161617" });
  }
  return `<div class="qr" role="img" aria-label="${esc(label)}">${qrHtml}<span class="center">${MARK}</span></div>`;
}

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
    mine.sourceTx = await relaySaw(mine.requestId, 60 * 60_000);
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
  const best = chosen();
  const was = from;
  from = to;
  to = was;
  if (best) amountText = num(best.qieOut, best.to.decimals).replace(/,/g, "");
  routeId = null;
  void requote();
}

// ── views ──
function header(): string {
  const live = (view === "run" && phase === "running") || (view === "deposit" && Boolean(deposit));
  const chip = me
    ? `<span class="who">${me.icon ? `<img src="${esc(me.icon)}" alt="">` : ""}${esc(short(me.address))}<button class="x" data-act="disconnect" aria-label="Disconnect the wallet" title="Disconnect">${CROSS}</button></span>`
    : "";
  return `<header class="top">${MARK}<b>Todoku Bridge</b><span class="right">${live ? '<span class="live updating"><i></i>Live</span>' : ""}${chip}</span></header>`;
}
function sheetHead(title: string, back: string | null, sub?: string): string {
  return `<div class="sheet-head">${back ? `<button class="back" data-act="${back}" aria-label="Back">${BACK}</button>` : ""}<div><h3>${esc(title)}</h3>${sub ? `<p class="hint">${esc(sub)}</p>` : ""}</div></div>`;
}

function routeRow(r: Route, selected: boolean): string {
  const fees = r.costs.reduce((s, c) => s + c.usd, 0);
  const tags = r.tags.map((t) => `<span class="tag${t === "fastest" ? " ink" : ""}">${t === "best" ? "Best" : "Fastest"}</span>`).join("");
  return `<button class="route" data-act="route" data-id="${esc(r.id)}" aria-pressed="${selected}">
    <span style="min-width:0"><span class="name">${esc(r.legs.map((l) => l.provider).join(" → "))}${tags}</span>
    <span class="meta"><span>via ${LANE[r.lane].name}</span><span>${duration(r.etaSeconds)}</span><span>${usd(fees)} fees</span><span>${r.signatures} signature${r.signatures === 1 ? "" : "s"}</span></span></span>
    <span class="out">${num(r.qieOut, r.to.decimals)}<small>${esc(r.to.symbol)}</small></span></button>`;
}

function mainView(): string {
  if (!from || !to) return "";
  const best = chosen();
  const block = blocking(best);
  const away = elsewhere(best);
  const routes = quote?.routes ?? [];
  const shown = allRoutes ? routes : routes.slice(0, 3);
  const getText = best ? num(best.qieOut, best.to.decimals) : quoting ? "…" : "0";
  const warn = best?.conditions.filter((c) => !c.blocks) ?? [];
  const send = `<div class="panel"><span class="label">You send</span>
    <div class="row"><input class="amount" id="amount" inputmode="decimal" autocomplete="off" aria-label="Amount to send" value="${esc(amountText)}" placeholder="0">
    <button class="pill" data-act="pick-from">${tokIcon(from)}${esc(from.symbol)}${CHEV}</button></div>
    <div class="sub"><span>${best?.usdIn ? usd(best.usdIn) : ""}</span><span>on ${esc(chainName(from.chainId))}</span></div></div>`;
  const get = `<div class="panel"><span class="label">You get</span>
    <div class="row"><div class="amount out" aria-live="polite">${getText}</div>
    <button class="pill" data-act="pick-to">${tokIcon(to)}${esc(to.symbol)}${CHEV}</button></div>
    <div class="sub"><span>${best?.usdOut ? usd(best.usdOut) : ""}</span><span>${best ? `at least ${num(best.qieOutMin, best.to.decimals)}` : `on ${esc(chainName(to.chainId))}`}</span></div></div>`;
  const list = routes.length
    ? `<div class="routes"><h4><span>Routes</span><span>${routes.length}</span></h4>${shown.map((r) => routeRow(r, r.id === best?.id)).join("")}${routes.length > 3 ? `<button class="more" data-act="more">${allRoutes ? "Fewer routes" : `${routes.length - 3} more route${routes.length - 3 === 1 ? "" : "s"}`}</button>` : ""}</div>`
    : "";
  const off = (quote?.unavailable ?? []).map((u) => `<div class="off"><b>${esc(u.label)}</b> · ${esc(u.copy)}</div>`).join("");
  const notes = [...(quote?.notices ?? []), ...warn.map((c) => c.copy)].map((n) => `<div class="notice">${esc(n)}</div>`).join("");
  const blockHtml = block ? `<div class="notice">${esc(block.copy)}${block.fix?.amount ? `<br><button class="fix" data-act="fix" data-amount="${esc(block.fix.amount)}">${esc(block.fix.label)}</button>` : ""}</div>` : "";
  let actions: string;
  if (!tools()) actions = `<button class="primary" data-act="open-link">${OPEN}Open in Todoku Bridge</button>`;
  else if (away) actions = `<p class="hint">${esc(away)}</p><button class="primary" data-act="open-link">${OPEN}Finish in Todoku Bridge</button>`;
  else if (scansIn(from.chainId) && !out()) {
    // Solana and Tron: the money comes from any wallet or exchange by scanning; the release on BNB Chain is still
    // signed in the person's own EVM wallet, where the QIE lands.
    const chain = esc(chainName(from.chainId));
    actions = me
      ? `<button class="primary" data-act="deposit" ${best && !block && !quoting && samePriced() ? "" : "disabled"}>${quoting || !samePriced() ? "Pricing…" : `Send from any ${chain} wallet`}</button><p class="hint">Scan with your ${chain} wallet or send from an exchange. The QIE lands at ${esc(short(me.address))}, which signs one release.</p>`
      : `<button class="primary" data-act="connect" ${best && !block ? "" : "disabled"}>Connect an EVM wallet</button><p class="hint">You’ll send the ${esc(from.symbol)} by scanning from any ${chain} wallet or exchange. An EVM wallet (MetaMask, Trust…) receives it and signs one release to get QIE.</p>`;
  } else if (isTon(from.chainId) && !out()) {
    // TON: a TON wallet sends it (TON Connect), and the EVM wallet receives it and signs the one release.
    // The wallet it comes from first (TON), then the EVM wallet it lands in, which signs the one release.
    if (!ton) actions = `<button class="primary" data-act="ton-connect" ${best && !block ? "" : "disabled"}>Connect a TON wallet</button><p class="hint">Tonkeeper, Telegram Wallet or MyTonWallet sends the ${esc(from.symbol)}.${me ? ` The QIE lands at ${esc(short(me.address))}.` : " Then an EVM wallet (MetaMask, Trust…) receives it and signs one release to get QIE."}</p>`;
    else if (!me) actions = `<div class="who-ton">TON: ${esc(ton.name)}<button class="x" data-act="ton-disconnect" aria-label="Disconnect the TON wallet" title="Disconnect">${CROSS}</button></div><button class="primary" data-act="connect" ${best && !block ? "" : "disabled"}>Connect an EVM wallet</button><p class="hint">It receives WQIE on BNB Chain and signs one release to get QIE.</p>`;
    else actions = `<div class="who-ton">TON: ${esc(ton.name)}<button class="x" data-act="ton-disconnect" aria-label="Disconnect the TON wallet" title="Disconnect">${CROSS}</button></div><button class="primary" data-act="review" ${best && !block && !quoting && samePriced() && pricedTon === ton.raw ? "" : "disabled"}>${quoting || !samePriced() || pricedTon !== ton.raw ? "Pricing…" : "Review"}</button>`;
  } else if (!me) actions = `<button class="primary" data-act="connect" ${best && !block ? "" : "disabled"}>Connect wallet</button>`;
  else {
    const canDeposit = Boolean(best && !out() && isEvm(from.chainId) && to.chainId === QIE.id && to.symbol === "QIE");
    actions = `<button class="primary" data-act="review" ${best && !block && !quoting && samePriced() ? "" : "disabled"}>${quoting || !samePriced() ? "Pricing…" : "Review"}</button>${canDeposit ? '<button class="ghost" data-act="deposit">Send from an exchange instead</button>' : ""}`;
  }
  return `<section class="panels">${send}<button class="flip" data-act="flip" aria-label="Swap directions">${FLIP}</button>${get}</section>
    ${quoting && !routes.length ? '<div class="skeleton"><div style="height:56px"></div></div>' : list}${off}${notes}${blockHtml}
    <p class="error" role="alert">${esc(quoteError)}</p>${actions}`;
}

function pickView(): string {
  const qieSide = (picking === "to") !== out();
  const title = picking === "from" ? "What you send" : "What lands";
  const chips = qieSide
    ? ""
    : `<div class="chains" role="toolbar" aria-label="Chain"><button data-act="chain" data-id="" aria-pressed="${pickChain === null}">All</button>${PICK_ORDER.map((k) => config.chains.find((c) => c.key === k))
        .filter((c): c is Chain => Boolean(c))
        .map((c) => `<button data-act="chain" data-id="${c.id}" aria-pressed="${pickChain === c.id}"><img src="${esc(asset(c.logo))}" alt="">${esc(c.name)}</button>`)
        .join("")}</div>`;
  const list = pickList();
  const current = picking === "from" ? from : to;
  const rows = tokens
    ? list.length
      ? list
          .map((t, i) => {
            const on = current && current.chainId === t.chainId && current.address.toLowerCase() === t.address.toLowerCase();
            return `<button class="item" data-act="pick" data-i="${i}" aria-pressed="${Boolean(on)}">${tokIcon(t)}<span class="grow"><b>${esc(t.symbol)}${on ? `<span class="tick">${CHECK}</span>` : ""}</b><span>${esc(t.name || t.symbol)} · ${esc(chainName(t.chainId))}</span></span></button>`;
          })
          .join("")
      : '<p class="hint">Nothing by that name. Try a token address.</p>'
    : '<div class="skeleton"><div></div><div></div><div></div></div>';
  return `<div class="sheet">${sheetHead(title, "back-main")}${qieSide ? '<p class="hint">On QIE the bridge takes and delivers these.</p>' : `<input class="search" id="search" placeholder="Search a token or paste an address" autocomplete="off" value="${esc(pickQuery)}">${chips}`}<div class="list">${rows}</div></div>`;
}

function connectView(): string {
  const logos = WALLETS.map((w) => `<img src="${esc(config.origin)}/wallets/${w}.svg" alt="">`).join("");
  const code = wcUri
    ? qr(wcUri, "Scan to connect your wallet")
    : connectError
      ? `<button class="ghost" data-act="connect" style="width:auto">New code</button>`
      : '<div class="qr" style="display:grid;place-items:center"><span class="spin" style="color:#161617"></span></div>';
  return `<div class="sheet">${sheetHead("Connect your wallet", "back-main", "Scan with MetaMask, Trust, Rainbow or any WalletConnect wallet. You approve every step in it.")}
    <div class="qrbox"><span class="wallets">${logos}</span>${code}
    <button class="ghost" data-act="copy-uri" ${wcUri ? "" : "disabled"} style="width:auto;min-height:38px">${COPY}${copied === "uri" ? "Copied" : "Copy link"}</button></div>
    <div class="watch">${connectError ? `<span class="error">${esc(connectError)}</span>` : '<span class="ping" aria-hidden="true"></span>Waiting for your wallet'}</div></div>`;
}

/** TON Connect: a QR per wallet app (a phone camera opens Tonkeeper's or Telegram's link; any wallet's scanner reads tc://). */
function tonView(): string {
  const tab = (id: TonApp, label: string) => `<button class="chip${tonApp === id ? " on" : ""}" data-act="ton-app" data-app="${id}" aria-pressed="${tonApp === id}">${label}</button>`;
  const code = tonLink
    ? qr(tonLink, "Scan to connect your TON wallet")
    : tonError
      ? `<button class="ghost" data-act="ton-connect" style="width:auto">New code</button>`
      : '<div class="qr" style="display:grid;place-items:center"><span class="spin" style="color:#161617"></span></div>';
  const how = tonApp === "any" ? "Open your TON wallet’s own scanner (MyTonWallet, Tonhub…) and scan." : "Scan with your phone’s camera: it opens the wallet. Approve the connection there.";
  return `<div class="sheet">${sheetHead("Connect your TON wallet", "back-main", how)}
    <div class="qrbox"><span class="chips">${tab("tonkeeper", "Tonkeeper")}${tab("telegram", "Telegram Wallet")}${tab("any", "Other")}</span>${code}
    <button class="ghost" data-act="copy-ton" ${tonLink ? "" : "disabled"} style="width:auto;min-height:38px">${COPY}${copied === "ton" ? "Copied" : "Copy link"}</button></div>
    <div class="watch">${tonError ? `<span class="error">${esc(tonError)}</span>` : '<span class="ping" aria-hidden="true"></span>Waiting for your TON wallet'}</div></div>`;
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

const GAS_TEXT: Record<Gas["how"], (g: Gas) => string> = {
  held: (g) => `You pay it in ${g.symbol}`,
  keeps: () => "Taken from the amount",
  gasless: () => "None: you sign a message",
  relay: () => "Comes with Relay",
  cover: () => "Paid by Todoku",
  short: (g) => `Needs about ${Number(formatUnits(BigInt(g.need), 18)).toPrecision(2)} ${g.symbol}`,
};

function reviewView(): string {
  const r = chosen();
  if (!r || !from || !to || !me) return mainView();
  const fees = r.costs.reduce((s, c) => s + c.usd, 0);
  const facts: [string, string][] = [
    ["You send", `${num(amountRaw, from.decimals)} ${from.symbol} on ${chainName(from.chainId)}`],
    ["You get", `${num(r.qieOut, r.to.decimals)} ${r.to.symbol} (at least ${num(r.qieOutMin, r.to.decimals)})`],
    ["Lands at", `${short(me.address)} on QIE`],
    ["Route", r.legs.map((l) => l.provider).join(" → ")],
    ["Time", `about ${duration(r.etaSeconds)}`],
    ["Fees", usd(fees)],
    ...r.gas.map((g): [string, string] => [`Network fee on ${chainName(g.chainId)}`, GAS_TEXT[g.how](g)]),
    ["In your wallet", `${r.signatures} signature${r.signatures === 1 ? "" : "s"}`],
  ];
  return `<div class="sheet">${sheetHead("Review", "back-main")}
    <ul class="facts">${facts.map(([k, v]) => `<li><span>${esc(k)}</span><span>${esc(v)}</span></li>`).join("")}</ul>
    <p class="hint">Two signatures is normal: the deposit on ${esc(chainName(from.chainId))}, then the release on ${LANE[r.lane].name}. Todoku takes no fee and never holds your money.</p>
    <p class="error" role="alert">${esc(quoteError)}</p>
    <button class="primary" data-act="sign" ${quoting || blocking(r) || !samePriced() ? "disabled" : ""}>${quoting ? '<span class="spin"></span>Pricing again' : `Sign in ${esc(me.name)}`}</button></div>`;
}

/** What the QR carries: Solana Pay's transfer request (amount and token, read by Solana wallets), else the address. */
function depositQr(address: string): string {
  if (!from || chainOf(from.chainId)?.kind !== "svm") return address;
  const amount = formatUnits(BigInt(amountRaw), from.decimals);
  return `solana:${address}?amount=${amount}${NON_EVM_NATIVE.includes(from.address) ? "" : `&spl-token=${from.address}`}`;
}

function refundForm(): string {
  if (!from) return "";
  const chain = esc(chainName(from.chainId));
  return `<label class="field"><span>Your ${chain} address, in case it comes back</span><input id="refund" autocomplete="off" spellcheck="false" placeholder="${chainOf(from.chainId)?.kind === "svm" ? "Solana address" : "T…"}" value="${esc(refundOn)}"></label>
    <p class="hint">If Relay can’t fill it, your ${esc(from.symbol)} goes back there, not to an exchange that may not credit it.</p>
    <p class="error" role="alert">${esc(runError)}</p>
    <button class="primary" data-act="deposit-go">Get the deposit address</button>`;
}

function depositView(): string {
  if (!from) return "";
  if (!deposit && scansIn(from.chainId) && !runError.startsWith("Deposit addresses") && (!looksLike(from.chainId, refundOn.trim()) || runError)) {
    return `<div class="sheet">${sheetHead(`Send ${formatUnits(BigInt(amountRaw), from.decimals)} ${from.symbol}`, "back-main", `From any ${chainName(from.chainId)} wallet or exchange, by scanning. The release after it is signed in your connected wallet.`)}${refundForm()}</div>`;
  }
  const body = deposit
    ? `<div class="qrbox">${qr(depositQr(deposit.address), "Deposit address")}<p class="addr">${esc(deposit.address.slice(0, 6))}<b></b>${esc(deposit.address.slice(6, -4))}<b>${esc(deposit.address.slice(-4))}</b></p>
      <div class="btns"><button class="ghost" data-act="copy-address">${COPY}${copied === "address" ? "Copied" : "Copy address"}</button><button class="ghost" data-act="copy-amount">${COPY}${copied === "amount" ? "Copied" : "Copy amount"}</button></div></div>
      <ul class="facts"><li><span>Send exactly</span><span>${esc(formatUnits(BigInt(amountRaw), from.decimals))} ${esc(from.symbol)}</span></li><li><span>Network</span><span>${esc(chainName(from.chainId))} only</span></li><li><span>You get about</span><span>${num(run?.quotedQie ?? deposit.wqieOut, 18)} QIE</span></li><li><span>Then</span><span>Release in ${esc(me?.name ?? "your wallet")}</span></li></ul>
      <div class="watch">${runError ? `<span class="error">${esc(runError)}</span>` : `<span class="ping" aria-hidden="true"></span>Watching for your ${esc(from.symbol)}`}</div>`
    : runError
      ? `<p class="error">${esc(runError)}</p>`
      : '<div class="skeleton"><div style="height:184px"></div><div></div></div>';
  return `<div class="sheet">${sheetHead(`Send ${formatUnits(BigInt(amountRaw), from.decimals)} ${from.symbol}`, "back-main", `From an exchange or any wallet, on ${chainName(from.chainId)}. The release after it is signed in your connected wallet.`)}${body}</div>`;
}

function stepRow(s: StepView, i: number): string {
  const dot = s.state === "done" || s.state === "skipped" ? CHECK : s.state === "failed" ? "!" : s.state === "refund" ? "↩" : String(i + 1);
  const note = s.note ?? (s.state === "now" && s.eta ? `About ${duration(s.eta)}` : s.who === "you" && s.state === "todo" ? "You sign" : "");
  const tx = s.tx ? `<a href="${esc(txUrl(s.chainId, s.tx))}" data-act="tx" data-url="${esc(txUrl(s.chainId, s.tx))}">View</a>` : "<span></span>";
  return `<li class="${s.state}"><span class="dot">${dot}</span><span><b>${esc(s.label)}</b>${note ? `<span>${esc(note)}</span>` : ""}</span>${tx}</li>`;
}

function runView(): string {
  const t = transfer;
  const outSym = t?.kind === "plan" && t.to ? t.to.symbol : "QIE";
  const outDec = t?.kind === "plan" && t.to ? t.to.decimals : 18;
  const head = t
    ? `${num(t.from.amount, t.from.decimals)} ${t.from.symbol} on ${chainName(t.from.chainId)} → ${landed !== null ? num(landed, 18) : `about ${num(t.quotedQie, outDec)}`} ${outSym}${t.kind === "plan" && t.to ? ` on ${chainName(t.to.chainId)}` : ""}`
    : run
      ? `${num(run.amount, run.from.decimals)} ${run.from.symbol} on ${chainName(run.from.chainId)} → about ${num(run.quotedQie, 18)} QIE`
      : "";
  const signing = steps.find((s) => s.state === "now" && s.who === "you");
  const signal =
    phase === "running" && signing && me && !signing.tx
      ? `<div class="signal">${me.icon ? `<img src="${esc(me.icon)}" alt="">` : ""}<span><b>Open ${esc(me.name)}</b> on your phone to approve.</span></div>`
      : "";
  let foot = "";
  if (phase === "done" && landed === null && t) {
    foot = `<div class="landed"><span>Done</span><strong>${esc(outSym)}${t.to ? ` on ${esc(chainName(t.to.chainId))}` : ""}</strong><span>${esc(short(t.recipient ?? t.user))}</span></div>`;
  } else if (phase === "done" && landed !== null) {
    foot = `<div class="landed"><span>Landed on QIE</span><strong>${num(landed, 18)} QIE</strong><span>${esc(short(t?.user ?? ""))}</span></div>
      <div class="split"><button class="primary" data-act="todoku">Pay a bill with it</button><button class="ghost" data-act="again">Bridge more</button></div>`;
  } else if (phase === "refunded") foot = `<div class="notice">Nothing was lost: the refund went back to your wallet on ${esc(chainName(t?.from.chainId ?? 0))}.</div><button class="ghost" data-act="again">Start again</button>`;
  else if (phase === "failed") foot = `<p class="error" role="alert">${esc(runError)}</p><button class="primary" data-act="retry">Try again</button>`;
  else if (phase === "waiting" && t?.kind === "lane") foot = `<button class="primary" data-act="release">${me ? "Release your QIE" : "Connect wallet to release"}</button><p class="hint">Only the wallet that sent it (${esc(short(t.user))}) can release it.</p>`;
  else if (t?.kind === "plan" && phase !== "done") foot = `<button class="ghost" data-act="page">${OPEN}Continue on Todoku Bridge</button>`;
  const pageLink = page ? `<button class="more" data-act="page">Transfer page ↗</button>` : "";
  return `<div class="sheet"><div class="sheet-head"><div><h3>${esc(head)}</h3>${t ? `<p class="hint">${esc(t.id)}</p>` : ""}</div></div>
    ${signal}<ol class="steps">${steps.map(stepRow).join("")}</ol>${foot}${pageLink}</div>`;
}

function render(): void {
  const focused = document.activeElement as HTMLInputElement | null;
  const focusId = focused?.id;
  const caret = focused && "selectionStart" in focused ? focused.selectionStart : null;
  let body = "";
  if (view === "loading") body = '<div class="skeleton"><div style="width:40%"></div><div style="height:64px"></div><div style="height:64px"></div><div></div></div>';
  else if (view === "main") body = mainView();
  else if (view === "pick") body = pickView();
  else if (view === "connect") body = connectView();
  else if (view === "ton") body = tonView();
  else if (view === "review") body = reviewView();
  else if (view === "deposit") body = depositView();
  else body = runView();
  root.innerHTML = `<article class="card${painted ? "" : " enter"}">${header()}${body}</article>`;
  painted = painted || view !== "loading";
  if (focusId) {
    const again = document.getElementById(focusId) as HTMLInputElement | null;
    if (again) {
      again.focus();
      if (caret !== null) again.setSelectionRange(caret, caret);
    }
  }
}

function showError(message: string): void {
  view = "main";
  quoteError = message;
  root.innerHTML = `<article class="card">${header()}<p class="error">${esc(message)}</p></article>`;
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
      const typed = (document.getElementById("refund") as HTMLInputElement | null)?.value.trim() ?? refundOn;
      refundOn = typed;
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
root.addEventListener("input", (event) => {
  const el = event.target as HTMLInputElement;
  // Kept as typed, so a redraw (a fresh price) doesn't wipe it.
  if (el.id === "refund") refundOn = el.value.trim();
  if (el.id === "amount") {
    amountText = el.value.replace(/,/g, ".").replace(/[^\d.]/g, "");
    if (el.value !== amountText) el.value = amountText;
    // The old price no longer matches what's typed: Review waits for the new one.
    const review = root.querySelector<HTMLButtonElement>('[data-act="review"]');
    if (review) {
      review.disabled = true;
      review.textContent = "Pricing…";
    }
    scheduleQuote();
  } else if (el.id === "search") {
    pickQuery = el.value;
    pickSearch();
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
  if (context.theme) applyDocumentTheme(context.theme);
  if (context.styles?.variables) applyHostStyleVariables(context.styles.variables);
  if (context.styles?.css?.fonts) applyHostFonts(context.styles.css.fonts);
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
