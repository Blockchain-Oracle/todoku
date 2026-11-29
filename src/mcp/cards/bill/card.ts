/**
 * The Todoku bill card: an MCP App (io.modelcontextprotocol/ui) that chat apps draw when `quote` or `order_status`
 * answers. The person who asked can change the bill in place before anyone pays: tap the biller, the amount, the
 * number, the plan or the note, and it opens right there (one at a time), priced live in QIE through `price_bill`.
 * One "Update link" commits the changes (`update_bill`, a fresh link); paying waits, dimmed, until then.
 *
 * Paying happens right in the card, three ways, one open at a time:
 * - Wallet: scan the card's QR with a phone wallet (WalletConnect), and approve the one payment there
 *   (`bill_pay_tx` prices it for that wallet; QIE is added to the wallet if it's missing).
 * - Send QIE: the bill's own address on QIE (`bill_address`), as a QR any wallet or exchange can pay.
 * - Link: Todoku's pay page, as before.
 * Then the card follows the bill to Delivered by calling `order_status`.
 *
 * Built by scripts/build-widget.mjs into bill.js plus the wallet's chunk (served from Todoku's origin) and a small page.
 */
import { App, applyDocumentTheme, applyHostFonts, applyHostStyleVariables } from "@modelcontextprotocol/ext-apps";
import QRCode from "qrcode";

import { type BillCard, EDIT_KEY_META, formatCardMoney } from "@/mcp/bill-card";

import type { Connected, WalletConfig } from "./wallet";

/** The wallet's code (WalletConnect) loads only when someone connects, or comes back to a session they have. */
let walletCode: Promise<typeof import("./wallet")> | null = null;
const loadWallet = () => (walletCode ??= import("./wallet"));
const config = (window as unknown as { TODOKU_BILL?: WalletConfig }).TODOKU_BILL ?? null;

type Plan = { planCode: string; name: string; amountNaira: number };
type Biller = { serviceId: string; name: string; kind: string; country: string; logoUrl: string | null; choosesPlan: boolean; minimumNaira: number | null };
type Preview = {
  amountNaira: number | null;
  qieEstimate: number | null;
  minimumNaira: number | null;
  problem: string | null;
  network: { serviceId: string; name: string } | null;
  holder: string | null;
  checkProblem: string | null;
};
type Part = "biller" | "amount" | "plan" | "number" | "note";
/** What the person has changed and not saved yet. Empty strings and nulls mean "keep". */
type Draft = { serviceId: string; amount: number | null; plan: Plan | null; recipient: string; note: string };

const root = document.getElementById("root")!;
const app = new App({ name: "todoku-bill-card", version: "2.0.0" }, {}, { autoResize: true });

// ── state ──
let card: BillCard | null = null;
let draft: Draft | null = null;
let open: Part | null = null;
let preview: Preview | null = null;
let billers: Biller[] | null = null;
const plansFor = new Map<string, Plan[]>();
let query = "";
let saving = false;
let editError = "";
let flash = "";
let moved = "";
let confirmingCancel = false;
let qrFor = "";
let qrSvg = "";
let timer: ReturnType<typeof setTimeout> | undefined;
let priceTimer: ReturnType<typeof setTimeout> | undefined;
let priceSeq = 0;
/** When fast polling (every few seconds) began; pressing Open to pay starts it again. */
let fastSince = Date.now();
let told = "";
let answered = false;
/** What the last paint showed, so a part animates only when it appears. */
let painted = false;
let lastOpen: Part | null = null;
let lastDirty = false;
/** Edit keys this chat received (from quote or update_bill), by pay link. */
const editKeys = new Map<string, string>();

// ── paying in the card ──
type Way = "wallet" | "address" | "link";
type Inbox = { orderId: string; address: string; sendWei: string; receivedWei: string; expiresAt: string; paymentUri: string; status: string; orderStatus: string };
let way: Way = "wallet";
let me: Connected | null = null;
let wcUri = "";
let wcQr = "";
let connecting = false;
let connectError = "";
/** Where paying from the wallet stands. */
let paying: "" | "pricing" | "adding" | "approve" | "sent" = "";
let payError = "";
let short: { haveQie: number; needQie: number; bridgeUrl: string } | null = null;
let refund = "";
let inbox: Inbox | null = null;
let inboxQr = "";
let opening = false;
let addressError = "";
/** An order this card started (a wallet payment or a bill address): followed by id until it's done. */
let following: string | null = null;

// ── small helpers ──
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const KIND: Record<string, string> = { airtime: "Airtime", data: "Data", electricity: "Electricity", tv: "TV", exam: "Exam PIN" };
const NOUN: Record<string, string> = { phone: "Phone number", meter: "Meter number", smartcard: "Smartcard number", jamb_profile: "JAMB profile code" };
const PRESETS: Record<string, number[]> = { airtime: [200, 500, 1000, 2000, 5000], electricity: [2000, 5000, 10000, 20000] };
const money = (n: number, currency = card?.currency ?? "NGN") => formatCardMoney(n, currency);
const digits = (s: string) => s.replace(/\D/g, "");
const tools = () => Boolean(app.getHostCapabilities()?.serverTools);
const keyFor = (c: BillCard | null) => (c?.payLinkId ? editKeys.get(c.payLinkId) : undefined);
const canEdit = (c: BillCard) => c.stage === "pay" && Boolean(keyFor(c)) && tools();
const isTiles = (kind: string, country: string) => (kind === "airtime" || kind === "data") && country === "NG";

const MARK =
  '<svg class="mark" viewBox="0 0 32 32" role="img" aria-label="Todoku"><rect width="32" height="32" rx="8" fill="#161617"/>' +
  '<path d="M12.6 9.5h3v3.6h3.9v2.9h-3.9v5.3c0 .8.4 1.2 1.2 1.2h2.7v2.9h-3.3c-2.4 0-3.6-1.2-3.6-3.6V16h-2.1v-2.9h2.1z" fill="#f2efe9"/>' +
  '<circle cx="21.6" cy="10.4" r="2.5" fill="#ff5a1f"/></svg>';
const TICK = '<span class="tick" aria-hidden="true"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></span>';
const CHEV = '<svg class="chev" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>';
const CHECK = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';

function textOf(result: { content?: { type: string; text?: string }[] }): string {
  const text = result.content?.find((part) => part.type === "text")?.text ?? "That didn’t work. Try again.";
  return text.replace(/^[a-z_]+:\s*/, "").slice(0, 200);
}
function asCard(value: unknown): BillCard | null {
  const v = value as Partial<BillCard> | null | undefined;
  return v && v.kind === "bill_card" ? (v as BillCard) : null;
}
function keepEditKey(result: { _meta?: Record<string, unknown> }, next: BillCard | null): void {
  const key = result._meta?.[EDIT_KEY_META];
  if (typeof key === "string" && next?.payLinkId) editKeys.set(next.payLinkId, key);
}
function tellModel(text: string): void {
  app.updateModelContext({ content: [{ type: "text", text }] }).catch(() => {});
}
async function call<T>(name: string, args: Record<string, unknown>): Promise<{ ok: true; data: T; raw: Record<string, unknown> } | { ok: false; error: string }> {
  try {
    const result = await app.callServerTool({ name, arguments: args });
    if (result.isError) return { ok: false, error: textOf(result as never) };
    return { ok: true, data: result.structuredContent as T, raw: result as never };
  } catch {
    return { ok: false, error: "Couldn’t reach Todoku. Try again." };
  }
}

// ── the draft ──
function freshDraft(c: BillCard): Draft {
  return { serviceId: c.service.id, amount: c.service.choosesPlan ? null : c.amountNaira, plan: null, recipient: "", note: c.note ?? "" };
}
function currentBiller(): Biller | null {
  if (!card || !draft) return null;
  if (draft.serviceId === card.service.id) {
    const s = card.service;
    return { serviceId: s.id, name: s.name, kind: s.kind, country: "", logoUrl: s.logoUrl, choosesPlan: s.choosesPlan, minimumNaira: s.minNaira };
  }
  return billers?.find((b) => b.serviceId === draft!.serviceId) ?? null;
}
function isDirty(): boolean {
  if (!card || !draft) return false;
  return (
    draft.serviceId !== card.service.id ||
    (!card.service.choosesPlan && draft.amount !== card.amountNaira) ||
    draft.plan !== null ||
    draft.recipient !== "" ||
    draft.note.trim() !== (card.note ?? "")
  );
}
/** The amount the card shows now: the draft's, the chosen plan's, or the bill's. */
function shownAmount(): number {
  if (!card || !draft) return 0;
  if (draft.plan) return draft.plan.amountNaira;
  if (draft.amount !== null && !currentBiller()?.choosesPlan) return draft.amount;
  return card.amountNaira;
}

// ── pricing while editing (price_bill reads only) ──
function schedulePrice(delay = 350): void {
  clearTimeout(priceTimer);
  priceTimer = setTimeout(price, delay);
}
async function price(): Promise<void> {
  if (!card || !draft || !canEdit(card)) return;
  const seq = ++priceSeq;
  const biller = currentBiller();
  const args: Record<string, unknown> = { payLinkId: card.payLinkId, editKey: keyFor(card), serviceId: draft.serviceId };
  if (biller?.choosesPlan) {
    if (draft.plan) args.planCode = draft.plan.planCode;
    else args.amountNaira = card.amountNaira;
  } else if (draft.amount) args.amountNaira = draft.amount;
  if (draft.recipient) args.recipient = draft.recipient;
  const r = await call<Preview>("price_bill", args);
  if (seq !== priceSeq || !r.ok) return;
  preview = r.data;
  // A number on another network: airtime follows it; data needs a plan from that network.
  if (preview.network && draft.recipient) {
    const net = preview.network;
    moved =
      card.service.kind === "airtime"
        ? `${draft.recipient.slice(0, 4)} is on ${net.name}, so this is ${net.name} airtime now.`
        : `${draft.recipient.slice(0, 4)} is on ${net.name}. Pick a ${net.name} plan.`;
    if (draft.serviceId !== net.serviceId) {
      await ensureBillers();
      draft.serviceId = net.serviceId;
      draft.plan = null;
      if (card.service.kind !== "airtime") {
        open = "plan";
        void ensurePlans(net.serviceId);
      }
    }
  }
  render();
}

// ── lists the editors need (public tools: list_services) ──
async function ensureBillers(): Promise<void> {
  if (billers || !card) return;
  const r = await call<{ services: Biller[] }>("list_services", { kind: card.service.kind });
  billers = r.ok ? r.data.services : [];
}
async function ensurePlans(serviceId: string): Promise<void> {
  if (plansFor.has(serviceId)) return;
  const r = await call<{ plans: Plan[] }>("list_services", { serviceId });
  plansFor.set(serviceId, r.ok ? r.data.plans ?? [] : []);
  render();
}

// ── views ──
function logoTag(url: string | null, name: string, cls = "logo"): string {
  return url ? `<img class="${cls}" src="${esc(url)}" alt="">` : `<div class="mono" aria-hidden="true">${esc(name.slice(0, 1))}</div>`;
}
function steps(c: BillCard): string {
  const refund = c.stage === "refunding" || c.stage === "refunded";
  const labels = [c.stage === "wallet" ? "Sign" : "Pay", "Paid", refund ? (c.stage === "refunded" ? "Refunded" : "Refunding") : "Delivered"];
  const at = { pay: 0, wallet: 0, delivering: 2, review: 2, refunding: 2, delivered: 3, refunded: 3, expired: -1, cancelled: -1 }[c.stage];
  return `<ol class="steps">${labels.map((label, i) => `<li class="${at < 0 ? "" : i < at ? "done" : i === at ? "now" : ""}">${label}</li>`).join("")}</ol>`;
}
function tone(c: BillCard): string {
  if (c.stage === "delivered") return "ok";
  if (c.stage === "refunding" || c.stage === "refunded") return "refund";
  if (c.stage === "review") return "slow";
  if (c.stage === "expired" || c.stage === "cancelled") return "";
  return "live";
}

function header(c: BillCard, editable: boolean): string {
  const b = currentBiller();
  const name = b?.name ?? c.service.name;
  const logo = logoTag(b?.logoUrl ?? c.service.logoUrl, name);
  const typed = draft?.recipient ? draft.recipient : "";
  const sub = [typed || c.recipient, typed ? preview?.holder : c.holder].filter(Boolean).join(" · ");
  const test = c.testMode ? `<span class="test" title="Bills go through VTpass’s test system until live access opens. Your QIE and the escrow are real, on QIE mainnet.">Test bills</span>` : "";
  const who = `<div class="name">${esc(name)}<span class="kind">${esc(KIND[c.service.kind] ?? "")}</span>${test}</div><div class="sub">${esc(sub)}</div>`;
  const whoBlock = editable
    ? `<button class="tap who" data-part="biller" aria-expanded="${open === "biller"}" aria-label="Change the biller"><span style="min-width:0">${who}</span>${CHEV}</button>`
    : `<div class="who">${who}</div>`;
  return `<header class="head">${logo}${whoBlock}${MARK}</header>`;
}

function amountRow(c: BillCard, editable: boolean): string {
  const amount = money(shownAmount());
  const plan = draft?.plan?.name ?? c.plan;
  const choosesPlan = currentBiller()?.choosesPlan ?? c.service.choosesPlan;
  const estimate = preview?.qieEstimate ? `≈ ${preview.qieEstimate.toLocaleString("en-US", { maximumFractionDigits: 2 })} QIE now` : "";
  const amountEl =
    editable && !choosesPlan
      ? `<button class="tap amount" data-part="amount" aria-expanded="${open === "amount"}" aria-label="Change the amount">${amount}${CHEV}</button>`
      : `<div class="amount">${amount}</div>`;
  const lines: string[] = [];
  if (choosesPlan && plan) {
    lines.push(editable ? `<button class="tap line" data-part="plan" aria-expanded="${open === "plan"}">${esc(plan)}${CHEV}</button>` : `<span class="plan">${esc(plan)}</span>`);
  } else if (choosesPlan && editable) {
    lines.push(`<button class="tap line add" data-part="plan" aria-expanded="${open === "plan"}">Pick a plan${CHEV}</button>`);
  }
  if (editable && c.service.recipientKind in NOUN) {
    lines.push(`<button class="tap line" data-part="number" aria-expanded="${open === "number"}">${esc(NOUN[c.service.recipientKind].replace(" number", "").replace(" code", ""))}${CHEV}</button>`);
  }
  const note = draft ? draft.note.trim() : (c.note ?? "");
  if (editable) lines.push(`<button class="tap line${note ? "" : " add"}" data-part="note" aria-expanded="${open === "note"}">${note ? `“${esc(note.slice(0, 28))}”` : "Add a note"}${CHEV}</button>`);
  const lineRow = lines.length ? `<div class="lines">${lines.join("")}</div>` : "";
  const noteRow = !editable && c.note ? `<p class="note">“${esc(c.note)}”</p>` : "";
  return `<div class="amount-row"><div>${amountEl}</div>${estimate ? `<div class="qie">${estimate}</div>` : ""}</div>${lineRow}${noteRow}`;
}

function editor(c: BillCard): string {
  if (!open || !draft) return "";
  const enter = open !== lastOpen ? " enter" : "";
  if (open === "biller") {
    if (!billers) return `<section class="editor${enter}"><div class="empty">Loading billers…</div></section>`;
    const sameCountry = billers.filter((b) => b.country === (billers!.find((x) => x.serviceId === c.service.id)?.country ?? "NG"));
    if (isTiles(c.service.kind, sameCountry[0]?.country ?? "NG")) {
      return `<section class="editor${enter}"><div class="tiles">${sameCountry
        .map((b) => `<button class="tile" data-biller="${esc(b.serviceId)}" aria-pressed="${b.serviceId === draft!.serviceId}">${logoTag(b.logoUrl, b.name, "")}${esc(b.name)}</button>`)
        .join("")}</div><p class="hint">Ported number? Pick the network it’s on now.</p></section>`;
    }
    const q = query.trim().toLowerCase();
    const list = sameCountry.filter((b) => !q || b.name.toLowerCase().includes(q));
    return `<section class="editor${enter}"><input class="search" data-search placeholder="Search" value="${esc(query)}" aria-label="Search billers"><div class="list">${
      list.map((b) => `<button class="item" data-biller="${esc(b.serviceId)}" aria-pressed="${b.serviceId === draft!.serviceId}">${logoTag(b.logoUrl, b.name, "")}<span class="grow">${esc(b.name)}</span></button>`).join("") ||
      `<div class="empty">No biller matches.</div>`
    }</div></section>`;
  }
  if (open === "amount") {
    const min = currentBiller()?.minimumNaira ?? c.service.minNaira;
    const presets = c.currency === "NGN" ? (PRESETS[c.service.kind] ?? []) : [];
    const value = draft.amount ?? c.amountNaira;
    const hint = [min ? `From ${money(min)}` : "", preview?.problem ?? ""].filter(Boolean).join(" · ");
    return `<section class="editor${enter}"><label class="field"><span>Amount</span><div class="money"><b>${esc(money(0).replace(/[\d.,\s]+$/, ""))}</b><input data-amount inputmode="decimal" autocomplete="off" value="${value}" aria-label="Amount"></div></label>${
      presets.length ? `<div class="chips">${presets.map((v) => `<button type="button" class="chip${v === value ? " on" : ""}" data-preset="${v}">${money(v)}</button>`).join("")}</div>` : ""
    }${hint ? `<p class="hint">${esc(hint)}</p>` : ""}</section>`;
  }
  if (open === "plan") {
    const plans = plansFor.get(draft.serviceId);
    if (!plans) return `<section class="editor${enter}"><div class="empty">Loading plans…</div></section>`;
    const q = query.trim().toLowerCase();
    const list = plans.filter((p) => !q || p.name.toLowerCase().includes(q));
    const chosen = draft.plan?.planCode;
    return `<section class="editor${enter}">${moved && !draft.plan ? `<p class="moved">${esc(moved)}</p>` : ""}<input class="search" data-search placeholder="Search plans" value="${esc(query)}" aria-label="Search plans"><div class="list">${
      list
        .map(
          (p) =>
            `<button class="item" data-plan="${esc(p.planCode)}" aria-pressed="${chosen ? p.planCode === chosen : p.name === c.plan}"><span class="grow">${esc(p.name)}</span><span class="price">${money(p.amountNaira)}</span></button>`,
        )
        .join("") || `<div class="empty">No plan matches.</div>`
    }</div></section>`;
  }
  if (open === "number") {
    const kind = c.service.recipientKind;
    const status = preview?.holder ? `<div class="check">${CHECK}${esc(preview.holder)}</div>` : preview?.checkProblem ? `<p class="form-error">${esc(preview.checkProblem)}</p>` : "";
    return `<section class="editor${enter}"><label class="field"><span>${esc(NOUN[kind] ?? "Number")}</span><input data-recipient inputmode="numeric" autocomplete="off" value="${esc(draft.recipient)}" placeholder="Keep ${esc(c.recipient)}"></label>${
      moved && c.service.kind === "airtime" ? `<p class="moved">${esc(moved)}</p>` : ""
    }${status}</section>`;
  }
  return `<section class="editor${enter}"><label class="field"><span>Note to the payer</span><input data-note maxlength="80" autocomplete="off" value="${esc(draft.note)}" placeholder="Optional"></label></section>`;
}

function dirtyBar(): string {
  return `<div class="dirty${lastDirty ? "" : " enter"}" role="status"><span><i></i>Edited</span><button class="ghost" data-act="reset"${saving ? " disabled" : ""}>Reset</button><button class="primary" data-act="update"${saving ? " disabled" : ""}>${saving ? "Updating…" : "Update link"}</button></div>`;
}

const shortAddr = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
const qieText = (n: number) => `${n < 10 ? n.toFixed(3) : n.toFixed(2)} QIE`;
const weiToQie = (wei: string) => Number(BigInt(wei || "0")) / 1e18;
const timeOf = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
const qrOf = (value: string) => QRCode.toString(value, { type: "svg", margin: 0, errorCorrectionLevel: "M", color: { dark: "#161617", light: "#ffffff" } });

/** Three ways to pay, one open at a time: the wallet, the bill's own address, the pay page. */
function waysBlock(c: BillCard, dim: boolean): string {
  if (c.stage !== "pay" || !c.payUrl) return "";
  const tab = (id: Way, label: string) => `<button role="tab" data-way="${id}" aria-selected="${way === id}">${label}</button>`;
  const body = dim ? `<p class="hint">Update the link to pay the new bill.</p>` : way === "wallet" ? walletWay(c) : way === "address" ? addressWay() : linkWay(c);
  return `<section class="ways${dim ? " dim" : ""}" aria-disabled="${dim}">
      <div class="tabs" role="tablist" aria-label="How to pay">${tab("wallet", "Wallet")}${tab("address", "Send QIE")}${tab("link", "Link")}</div>
      ${body}
    </section>`;
}

function walletWay(c: BillCard): string {
  if (!config?.reownProjectId || !tools()) {
    return `<div class="way stack"><p>Wallets can’t connect inside this app. Send QIE to the bill’s own address, or open the link.</p></div>`;
  }
  if (me) {
    const icon = me.icon ? `<img src="${esc(me.icon)}" alt="">` : "";
    const busy: Record<string, string> = {
      pricing: "Getting today’s price…",
      adding: `Approve adding QIE in ${esc(me.name)}`,
      approve: `Approve the payment in ${esc(me.name)}`,
      sent: "Sent. Waiting for QIE to confirm it…",
    };
    const shortBlock = short
      ? `<div class="short" role="alert"><span>This wallet has ${qieText(short.haveQie)}. The bill needs up to ${qieText(short.needQie)} (the rest comes back).</span><button class="primary small" data-act="bridge">Bring QIE in</button></div>`
      : "";
    return `<div class="way stack">
        <div class="who-wallet">${icon}<div class="grow"><b>${esc(me.name)}</b><span>${shortAddr(me.address)}</span></div><button class="ghost" data-act="disconnect"${paying ? " disabled" : ""}>Disconnect</button></div>
        ${shortBlock}
        ${paying ? `<div class="busy" role="status"><i></i>${busy[paying]}</div>` : `<button class="primary" data-act="pay-wallet">Pay ${money(c.amountNaira)} with QIE</button>`}
        <p class="form-error" role="alert">${esc(payError)}</p>
        <p class="hint">One approval in your wallet. The escrow on QIE holds it until the bill arrives, or gives it back.</p>
      </div>`;
  }
  if (connecting) {
    if (!wcQr) return `<div class="way stack"><div class="busy" role="status"><i></i>Making a code…</div></div>`;
    return `<div class="way">
        <div class="qr" role="img" aria-label="QR code to connect your wallet">${wcQr}<span class="qr-mark">${MARK}</span></div>
        <div class="pay-side">
          <p>Scan with your phone’s wallet app: MetaMask, Trust, or any WalletConnect wallet. Then approve the connection.</p>
          <div class="actions"><button class="ghost small" data-act="copy-wc">Copy code</button><button class="ghost small" data-act="cancel-connect">Cancel</button></div>
        </div>
      </div>`;
  }
  return `<div class="way stack">
      <p>Scan a code with your phone’s wallet and approve the payment there. If your wallet doesn’t have QIE yet, it asks to add it.</p>
      <p class="form-error" role="alert">${esc(connectError)}</p>
      <button class="primary" data-act="connect">Connect wallet</button>
    </div>`;
}

function addressWay(): string {
  if (!tools()) return `<div class="way stack"><p>Open the link to get this bill’s own address.</p></div>`;
  if (inbox) {
    const send = weiToQie(inbox.sendWei);
    const got = weiToQie(inbox.receivedWei);
    const status =
      got > 0 && got < send
        ? `Received ${qieText(got)} of ${qieText(send)}. Send ${qieText(send - got)} more.`
        : got >= send
          ? "Received. Paying the bill…"
          : `Waiting for QIE · the price holds until ${timeOf(inbox.expiresAt)}`;
    return `<div class="way">
        <div class="qr" role="img" aria-label="QR code of this bill's address and amount">${inboxQr}<span class="qr-mark">${MARK}</span></div>
        <div class="pay-side">
          <div class="sendamt">Send ${qieText(send)}</div>
          <div class="addr">${esc(inbox.address)}</div>
          <div class="actions"><button class="ghost small" data-act="copy-address">Copy address</button><button class="ghost small" data-act="copy-amount">Copy amount</button></div>
          <div class="busy" role="status"><i></i>${esc(status)}</div>
        </div>
      </div>
      <p class="warn">Only QIE, on the QIE network. Anything it can’t use goes back to ${shortAddr(refund)}.</p>`;
  }
  return `<div class="way stack">
      <p>Send QIE to this bill’s own address from any wallet or exchange. If it can’t pay the bill, everything goes back to you.</p>
      <label class="field"><span>Your QIE address, for anything that comes back</span><input data-refund autocomplete="off" spellcheck="false" placeholder="0x…" value="${esc(refund)}"></label>
      <p class="form-error" role="alert">${esc(addressError)}</p>
      <button class="primary" data-act="open-address"${opening ? " disabled" : ""}>${opening ? "Getting its address…" : "Get its address"}</button>
    </div>`;
}

function linkWay(c: BillCard): string {
  return `<div class="way">
      <div class="qr" role="img" aria-label="QR code of the pay link">${qrSvg}<span class="qr-mark">${MARK}</span></div>
      <div class="pay-side">
        <p>Scan with your phone, or open it here. You pay with QIE on Todoku’s page, in your own wallet.</p>
        <div class="actions">
          <button class="primary" data-act="open">Open to pay</button>
          <button class="ghost" data-act="copy">Copy link</button>
        </div>
        <div class="link" id="link" hidden>${esc(c.payUrl ?? "")}</div>
      </div>
    </div>`;
}

function cancelBlock(): string {
  return `<section class="confirm" role="alertdialog" aria-label="Cancel this pay link">
      <p><strong>Cancel this pay link?</strong> Nobody will be able to pay it. You can always ask for a new one.</p>
      <p class="form-error" role="alert">${esc(editError)}</p>
      <div class="actions">
        <button class="danger" data-act="cancel-yes"${saving ? " disabled" : ""}>${saving ? "Cancelling…" : "Yes, cancel it"}</button>
        <button class="ghost" data-act="cancel-no"${saving ? " disabled" : ""}>Keep it</button>
      </div>
    </section>`;
}

function render(): void {
  if (!card) return;
  const c = card;
  const editable = canEdit(c);
  const dirty = editable && isDirty();
  const cancel = editable && !confirmingCancel && !dirty ? `<button class="text-btn" data-act="cancel-ask">Cancel link</button>` : "";
  const receipt = c.receiptUrl && c.stage !== "wallet" ? `<div class="actions"><button class="${c.finished ? "primary" : "ghost"}" data-act="receipt">View receipt</button></div>` : "";
  const focused = document.activeElement as HTMLInputElement | null;
  const focusKey = focused?.dataset ? Object.keys(focused.dataset)[0] : undefined;
  const caret = focused?.selectionStart ?? null;
  root.innerHTML = `<article class="card ${tone(c)}${painted ? "" : " enter"}">
      ${header(c, editable)}
      ${amountRow(c, editable)}
      ${editable ? editor(c) : ""}
      ${editError && !confirmingCancel ? `<p class="form-error" role="alert">${esc(editError)}</p>` : ""}
      ${dirty ? dirtyBar() : ""}
      ${steps(c)}
      <div class="status">${c.stage === "delivered" ? TICK : ""}<span class="pill">${c.stage === "delivered" ? "" : "<i></i>"}${esc(c.status)}</span>${
        c.detail ? `<span class="detail">${esc(c.detail)}</span>` : ""
      }${flash ? `<span class="flash">${esc(flash)}</span>` : ""}${cancel}</div>
      ${confirmingCancel ? cancelBlock() : waysBlock(c, dirty)}${receipt}
    </article>`;
  painted = true;
  lastOpen = editable ? open : null;
  lastDirty = dirty;
  // Keep typing where it was: the card redraws as prices arrive.
  if (focusKey) {
    const again = root.querySelector<HTMLInputElement>(`[data-${focusKey}]`);
    if (again) {
      again.focus();
      if (caret !== null) again.setSelectionRange(caret, caret);
    }
  }
  root.querySelectorAll<HTMLImageElement>("img").forEach((img) =>
    img.addEventListener("error", () => {
      img.style.visibility = "hidden";
    }),
  );
}

async function show(next: BillCard): Promise<void> {
  // A wallet payment whose price ran out before it reached QIE: nothing was taken, so the bill is payable again.
  if (following && next.orderId === following && next.stage === "expired") {
    following = null;
    paying = "";
    payError = "That price ran out before it reached QIE. Nothing was taken. Try again.";
    inbox = null;
    const again = card?.payLinkId ? await call<BillCard>("order_status", { payLinkId: card.payLinkId }) : null;
    const link = again?.ok ? asCard(again.data) : null;
    if (link) next = link;
  }
  const changedLink = !card || card.payLinkId !== next.payLinkId;
  // A new link (edited) gets fresh ways to pay: an address or a price belongs to the old one.
  if (changedLink && next.stage === "pay" && card?.stage === "pay") {
    inbox = null;
    inboxQr = "";
    short = null;
    payError = "";
    paying = "";
  }
  card = next;
  if (changedLink || !draft) {
    draft = freshDraft(next);
    preview = null;
    open = null;
    moved = "";
  }
  if (next.stage !== "pay") {
    open = null;
    confirmingCancel = false;
  }
  if (next.stage === "pay" && next.payUrl && qrFor !== next.payUrl) {
    qrSvg = await QRCode.toString(next.payUrl, { type: "svg", margin: 0, errorCorrectionLevel: "H", color: { dark: "#161617", light: "#ffffff" } });
    qrFor = next.payUrl;
  }
  render();
  if ((changedLink || !preview) && canEdit(next)) schedulePrice(0);
  // Let the model know how it ended, once, so the next turn can say "it arrived" without asking again.
  if (next.finished && told !== next.status) {
    told = next.status;
    tellModel(`Todoku card: ${next.service.name}, ${money(next.amountNaira)}: ${next.status}.`);
  }
}

function showError(text: string): void {
  root.innerHTML = `<article class="card"><header class="head"><div class="who"><div class="name">Todoku</div><div class="sub error">${esc(text)}</div></div>${MARK}</header></article>`;
}

// ── live status ──
/** Fast while someone is likely paying, slower after, and never once it's over. */
function schedule(): void {
  clearTimeout(timer);
  if (!card || card.finished || !tools()) return;
  const age = Date.now() - fastSince;
  const delay = age < 3 * 60_000 ? 6_000 : age < 20 * 60_000 ? 15_000 : age < 2 * 3_600_000 ? 45_000 : null;
  if (delay !== null) timer = setTimeout(poll, delay);
}
async function poll(): Promise<void> {
  if (!card) return;
  // The bill's own address: how much has arrived, until it pays (then the order is followed like any payment).
  if (inbox && !following && card.stage === "pay") {
    const r = await call<Inbox>("bill_address", { orderId: inbox.orderId });
    if (r.ok) {
      inbox = r.data;
      if (!["awaiting", "partial"].includes(inbox.status)) following = inbox.orderId;
      render();
    }
  }
  const args = following ? { orderId: following } : card.payLinkId ? { payLinkId: card.payLinkId } : card.orderId ? { orderId: card.orderId } : null;
  if (!args) return;
  const r = await call<BillCard>("order_status", args);
  // While someone is editing, a check only matters if the bill moved on (someone paid).
  if (r.ok) {
    const next = asCard(r.data);
    if (next && !(isDirty() && next.stage === "pay" && next.payLinkId === card.payLinkId)) await show(next);
  }
  schedule();
}

// ── changes ──
function setPart(part: Part): void {
  open = open === part ? null : part;
  query = "";
  editError = "";
  if (open === "biller") void ensureBillers().then(() => (render(), focusEditor()));
  if (open === "plan" && draft) void ensurePlans(draft.serviceId).then(focusEditor);
  render();
  focusEditor();
}

/** Puts the caret in the open editor's field (lists load after the editor opens, so this runs again then). */
function focusEditor(): void {
  root.querySelector<HTMLInputElement>(".editor [data-amount], .editor [data-recipient], .editor [data-note], .editor [data-search]")?.focus();
}

function pickBiller(serviceId: string): void {
  if (!card || !draft) return;
  draft.serviceId = serviceId;
  draft.plan = null;
  moved = "";
  const b = billers?.find((x) => x.serviceId === serviceId);
  if (b?.choosesPlan) {
    open = "plan";
    query = "";
    void ensurePlans(serviceId);
  } else open = null;
  render();
  schedulePrice(0);
}

/** Checks the draft the way the server will, then asks for a fresh link. */
async function update(): Promise<void> {
  const editKey = keyFor(card);
  if (!card || !draft || saving || !card.payLinkId || !editKey) return;
  const c = card;
  const biller = currentBiller();
  const args: Record<string, unknown> = { payLinkId: c.payLinkId, editKey };
  if (draft.serviceId !== c.service.id) args.serviceId = draft.serviceId;
  if (biller?.choosesPlan) {
    if (draft.plan) args.planCode = draft.plan.planCode;
    else if (draft.serviceId !== c.service.id) return fail(`Pick a ${biller.name} plan.`);
  } else if (draft.amount !== null && draft.amount !== c.amountNaira) {
    const min = biller?.minimumNaira ?? null;
    if (!(draft.amount > 0)) return fail("Enter an amount.");
    if (min && draft.amount < min) return fail(`The least ${biller?.name ?? c.service.name} takes is ${money(min)}.`);
    args.amountNaira = draft.amount;
  }
  if (draft.recipient) {
    const n = draft.recipient;
    const kind = c.service.recipientKind;
    const ok = kind === "phone" ? /^(0\d{10}|234\d{10})$/.test(n) : kind === "meter" ? /^\d{10,13}$/.test(n) : kind === "smartcard" ? /^\d{10,12}$/.test(n) : n.length >= 6;
    if (!ok) return fail(`That doesn’t look like a full ${NOUN[kind]?.toLowerCase() ?? "number"}.`);
    args.recipient = n;
  }
  if (draft.note.trim() !== (c.note ?? "")) args.note = draft.note.trim() || null;

  saving = true;
  editError = "";
  render();
  const result = await app.callServerTool({ name: "update_bill", arguments: args }).catch(() => null);
  saving = false;
  if (!result) return fail("Couldn’t reach Todoku. Try again.");
  const next = asCard(result.structuredContent);
  keepEditKey(result as never, next);
  if (result.isError || !next) return fail(textOf(result as never));
  flash = "Updated";
  fastSince = Date.now();
  await show(next);
  setTimeout(() => {
    flash = "";
    render();
  }, 2400);
  tellModel(
    `The person changed the bill in the Todoku card. It is now ${next.service.name} ${KIND[next.service.kind] ?? ""}, ${next.recipient}${next.plan ? `, ${next.plan}` : ""}: ${money(next.amountNaira)}. New pay link: ${next.payUrl} (the old link no longer works; follow it with order_status { payLinkId: "${next.payLinkId}" }).`,
  );
  schedule();

  function fail(message: string): void {
    editError = message;
    saving = false;
    render();
  }
}

/** Calls the link off (the server refuses if it's paid or someone is paying right now). */
async function cancelLink(): Promise<void> {
  const editKey = keyFor(card);
  if (!card || saving || !card.payLinkId || !editKey) return;
  saving = true;
  editError = "";
  render();
  const r = await call<BillCard>("cancel_bill", { payLinkId: card.payLinkId, editKey });
  saving = false;
  const next = r.ok ? asCard(r.data) : null;
  if (!next) {
    editError = r.ok ? "That didn’t work. Try again." : r.error;
    render();
    return;
  }
  confirmingCancel = false;
  await show(next);
  tellModel(`The person cancelled the pay link in the Todoku card (${next.service.name}, ${next.recipient}, ${money(next.amountNaira)}). Nobody can pay it now; nothing is owed.`);
}

// ── paying in the card ──
function walletGone(): void {
  me = null;
  paying = "";
  render();
}

async function connectWallet(): Promise<void> {
  if (!config || connecting) return;
  connecting = true;
  connectError = "";
  wcUri = "";
  wcQr = "";
  render();
  try {
    const wallet = await loadWallet();
    me = await wallet.connect(
      config,
      async (uri) => {
        wcUri = uri;
        wcQr = await qrOf(uri);
        if (connecting) render();
      },
      walletGone,
    );
    connecting = false;
    wcUri = "";
    wcQr = "";
    refund ||= me.address;
    render();
    tellModel(`The person connected the wallet ${me.address} in the Todoku card.`);
  } catch (error) {
    if (!connecting) return;
    connecting = false;
    wcUri = "";
    wcQr = "";
    const why = (await loadWallet()).walletError(error);
    connectError = why.startsWith("You declined") ? "You declined the connection in your wallet." : "Your wallet didn’t connect. Try a new code.";
    render();
  }
}

type PayTx = { notEnough?: boolean; haveQie?: number; needQie?: number; bridgeUrl?: string; orderId?: string; tx?: { to: string; data: string; value: string } };

/** QIE ready in the wallet, then a fresh price for exactly this wallet, then the one approval. */
async function payFromWallet(): Promise<void> {
  if (!card?.payLinkId || !me || !config || paying) return;
  const payLinkId = card.payLinkId;
  const from = me.address;
  payError = "";
  short = null;
  const wallet = await loadWallet();
  try {
    paying = "pricing";
    render();
    await wallet.prepare(config, () => {
      paying = "adding";
      render();
    });
    paying = "pricing";
    render();
    const r = await call<PayTx>("bill_pay_tx", { payLinkId, payer: from });
    if (!r.ok) throw new Error(r.error);
    if (r.data.notEnough) {
      paying = "";
      short = { haveQie: r.data.haveQie ?? 0, needQie: r.data.needQie ?? 0, bridgeUrl: r.data.bridgeUrl ?? "" };
      render();
      return;
    }
    const { orderId, tx } = r.data;
    if (!orderId || !tx) throw new Error("Todoku couldn’t price it. Try again.");
    paying = "approve";
    render();
    const hash = await wallet.sendTransaction(config, from, tx);
    paying = "sent";
    following = orderId;
    fastSince = Date.now();
    render();
    tellModel(`The person paid this bill from their wallet ${from} in the Todoku card (transaction ${hash} on QIE). It's followed with order_status { orderId: "${orderId}" }.`);
    const reported = await call<BillCard>("bill_paid", { orderId, txHash: hash });
    const next = reported.ok ? asCard(reported.data) : null;
    if (next) await show(next);
    schedule();
  } catch (error) {
    paying = "";
    payError = error instanceof Error && !("code" in error) ? error.message : wallet.walletError(error);
    render();
  }
}

async function openAddress(): Promise<void> {
  if (!card?.payLinkId || opening) return;
  const to = refund.trim();
  if (!/^0x[0-9a-fA-F]{40}$/.test(to)) {
    addressError = "Enter a QIE wallet address (0x…) for anything that comes back.";
    return render();
  }
  opening = true;
  addressError = "";
  render();
  const r = await call<Inbox>("bill_address", { payLinkId: card.payLinkId, refundTo: to });
  opening = false;
  if (!r.ok) {
    addressError = r.error;
    return render();
  }
  inbox = r.data;
  inboxQr = await qrOf(inbox.paymentUri);
  fastSince = Date.now();
  render();
  schedule();
  tellModel(`The person opened this bill's own QIE address in the Todoku card: send ${qieText(weiToQie(inbox.sendWei))} to ${inbox.address} on QIE (anything it can't use goes back to ${to}).`);
}

async function copyText(text: string, button: HTMLElement, label: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    button.textContent = "Copied";
    setTimeout(() => (button.textContent = label), 1600);
  } catch {
    button.textContent = "Couldn’t copy";
    setTimeout(() => (button.textContent = label), 1600);
  }
}

// ── events ──
root.addEventListener("click", async (event) => {
  const target = event.target as HTMLElement;
  if (!card) return;
  const part = target.closest<HTMLElement>("[data-part]")?.dataset.part as Part | undefined;
  if (part) return setPart(part);
  const biller = target.closest<HTMLElement>("[data-biller]")?.dataset.biller;
  if (biller) return pickBiller(biller);
  const planCode = target.closest<HTMLElement>("[data-plan]")?.dataset.plan;
  if (planCode && draft) {
    draft.plan = plansFor.get(draft.serviceId)?.find((p) => p.planCode === planCode) ?? null;
    open = null;
    render();
    return schedulePrice(0);
  }
  const preset = target.closest<HTMLElement>("[data-preset]")?.dataset.preset;
  if (preset && draft) {
    draft.amount = Number(preset);
    render();
    return schedulePrice(0);
  }
  const nextWay = target.closest<HTMLElement>("[data-way]")?.dataset.way as Way | undefined;
  if (nextWay) {
    way = nextWay;
    if (way === "address" && me && !refund) refund = me.address;
    return render();
  }
  const act = target.closest<HTMLElement>("[data-act]")?.dataset.act;
  if (!act) return;
  const button = target.closest<HTMLElement>("button");
  if (act === "connect") return void connectWallet();
  if (act === "cancel-connect") {
    connecting = false;
    wcQr = "";
    return render();
  }
  if (act === "copy-wc" && wcUri && button) return void copyText(wcUri, button, "Copy code");
  if (act === "disconnect") {
    await (await loadWallet()).disconnect();
    return walletGone();
  }
  if (act === "pay-wallet") return void payFromWallet();
  if (act === "bridge" && short?.bridgeUrl) {
    await app.openLink({ url: short.bridgeUrl }).catch(() => {});
    return;
  }
  if (act === "open-address") return void openAddress();
  if (act === "copy-address" && inbox && button) return void copyText(inbox.address, button, "Copy address");
  if (act === "copy-amount" && inbox && button) return void copyText(String(weiToQie(inbox.sendWei)), button, "Copy amount");
  if (act === "open" && card.payUrl) {
    fastSince = Date.now();
    schedule();
    const opened = await app.openLink({ url: card.payUrl }).catch(() => ({ isError: true }));
    if (opened.isError) document.getElementById("link")?.removeAttribute("hidden");
  } else if (act === "copy" && card.payUrl) {
    const button = target.closest("button")!;
    try {
      await navigator.clipboard.writeText(card.payUrl);
      button.textContent = "Copied";
      setTimeout(() => (button.textContent = "Copy link"), 1600);
    } catch {
      document.getElementById("link")?.removeAttribute("hidden");
    }
  } else if (act === "receipt" && card.receiptUrl) {
    await app.openLink({ url: card.receiptUrl }).catch(() => {});
  } else if (act === "reset") {
    draft = freshDraft(card);
    open = null;
    moved = "";
    editError = "";
    render();
    schedulePrice(0);
  } else if (act === "update") {
    await update();
  } else if (act === "cancel-ask") {
    confirmingCancel = true;
    editError = "";
    render();
  } else if (act === "cancel-no") {
    confirmingCancel = false;
    editError = "";
    render();
  } else if (act === "cancel-yes") {
    await cancelLink();
  }
});

root.addEventListener("input", (event) => {
  const input = event.target as HTMLInputElement;
  if (!draft || !card) return;
  if (input.dataset.search !== undefined) {
    query = input.value;
    return render();
  }
  if (input.dataset.amount !== undefined) {
    const clean = input.value.replace(",", ".").replace(/[^\d.]/g, "");
    draft.amount = clean ? Number(clean) : null;
    render();
    return schedulePrice();
  }
  if (input.dataset.recipient !== undefined) {
    draft.recipient = digits(input.value);
    moved = "";
    if (preview) preview = { ...preview, holder: null, checkProblem: null, network: null };
    render();
    return schedulePrice(500);
  }
  if (input.dataset.note !== undefined) {
    draft.note = input.value;
    render();
  }
  if (input.dataset.refund !== undefined) {
    refund = input.value.trim();
    addressError = "";
  }
});

root.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && (event.target as HTMLElement).dataset?.refund !== undefined) {
    event.preventDefault();
    return void openAddress();
  }
  if (event.key === "Enter" && (event.target as HTMLElement).tagName === "INPUT" && isDirty()) {
    event.preventDefault();
    void update();
  }
  if (event.key === "Escape" && open) {
    open = null;
    render();
  }
});

// ── host ──
app.ontoolinput = ({ arguments: args }) => {
  // A chat app that draws the card but never hands it the result: after a while, the card asks for it itself.
  const a = (args ?? {}) as { payLinkId?: string; orderId?: string };
  if (!a.payLinkId && !a.orderId) return;
  setTimeout(async () => {
    if (answered || card) return;
    const r = await call<BillCard>("order_status", a.payLinkId ? { payLinkId: a.payLinkId } : { orderId: a.orderId });
    const next = r.ok ? asCard(r.data) : null;
    if (next && !card) await show(next);
  }, 8_000);
};

app.ontoolresult = (result) => {
  answered = true;
  const next = asCard(result.structuredContent);
  keepEditKey(result as never, next);
  if (!next) {
    showError(result.isError ? textOf(result as never) : "Nothing to show for this one.");
    return;
  }
  void show(next).then(() => {
    // A card replayed from an old chat may be out of date: check at once, then keep going.
    fastSince = Date.now();
    if (!next.finished) void poll();
  });
};

app.onhostcontextchanged = (context) => {
  if (context.theme) applyDocumentTheme(context.theme);
  if (context.styles?.variables) applyHostStyleVariables(context.styles.variables);
  if (context.styles?.css?.fonts) applyHostFonts(context.styles.css.fonts);
};

app.onteardown = async () => {
  clearTimeout(timer);
  clearTimeout(priceTimer);
  card = null;
  return {};
};

await app.connect();
const context = app.getHostContext();
if (context) app.onhostcontextchanged?.(context);
// The bill can arrive before the connection settles, when the card can't yet tell it may call tools: draw it again
// now (editable) and price it.
if (card) {
  render();
  if (canEdit(card) && !preview) schedulePrice(0);
}
// A wallet this chat app's sandbox already connected (here or in the Todoku Bridge card) comes back without a new code.
try {
  if (config?.reownProjectId && Object.keys(localStorage).some((k) => k.startsWith("wc@2"))) {
    me = await (await loadWallet()).restore(config, walletGone);
    if (me) {
      refund ||= me.address;
      if (card) render();
    }
  }
} catch {
  // No storage in this chat app: connect fresh each time.
}
