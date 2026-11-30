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
import { App, applyDocumentTheme } from "@modelcontextprotocol/ext-apps";
import { ArrowRight, ArrowUpRight, BadgeCheck, Check, ChevronDown, Clock3, Copy, Loader2, QrCode, RotateCcw, Search, ShieldCheck, Wallet, X } from "lucide-react";
import { type ReactNode, useState } from "react";
import { createRoot } from "react-dom/client";

import { OrderTimeline } from "@/components/app/order/order-timeline";
import { OperatorLogo } from "@/components/app/pay/operator-logo";
import { Button } from "@/components/ui/button";
import { FormError } from "@/components/ui/form-error";
import { Input } from "@/components/ui/input";
import { QRCode } from "@/components/ui/qr-code";
import { Skeleton } from "@/components/ui/skeleton";
import { useNow } from "@/hooks/use-now";
import { setAssetBase } from "@/lib/asset";
import { formatToken } from "@/lib/format";
import { cn } from "@/lib/utils";

import { type BillCard, EDIT_KEY_META, formatCardMoney } from "@/mcp/bill-card";

import type { Connected, WalletConfig } from "./wallet";

/** The wallet's code (WalletConnect) loads only when someone connects, or comes back to a session they have. */
let walletCode: Promise<typeof import("./wallet")> | null = null;
const loadWallet = () => (walletCode ??= import("./wallet"));
const config = (window as unknown as { TODOKU_BILL?: WalletConfig }).TODOKU_BILL ?? null;
// Todoku's images and fonts live on its own site; the card runs in the chat app's sandbox.
if (config) {
  setAssetBase(config.origin);
  for (const [family, file] of [
    ["Funnel Sans", "funnel-sans"],
    ["Funnel Display", "funnel-display"],
    ["Geist Mono", "geist-mono"],
  ] as const) {
    const face = new FontFace(family, `url(${config.origin}/fonts/${file}.woff2)`, { weight: "100 900", display: "swap" });
    void face.load().then((loaded) => document.fonts.add(loaded)).catch(() => {});
  }
}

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
let timer: ReturnType<typeof setTimeout> | undefined;
let priceTimer: ReturnType<typeof setTimeout> | undefined;
let priceSeq = 0;
/** When fast polling (every few seconds) began; pressing Open to pay starts it again. */
let fastSince = Date.now();
let told = "";
let answered = false;
/** What the last paint showed, so a part animates only when it appears. */
/** Edit keys this chat received (from quote or update_bill), by pay link. */
const editKeys = new Map<string, string>();

// ── paying in the card ──
type Inbox = { orderId: string; address: string; refundTo: string; sendWei: string; receivedWei: string; expiresAt: string; paymentUri: string; scanUrl?: string; status: string; orderStatus: string };
/** Paying by sending QIE to the bill's own address (instead of from a connected wallet). */
let sending = false;
/** Why the card has nothing to show (a tool error). */
let failure = "";
let me: Connected | null = null;
let wcUri = "";
let connecting = false;
let connectError = "";
/** Where paying from the wallet stands. */
let paying: "" | "pricing" | "adding" | "approve" | "sent" = "";
let payError = "";
let short: { haveQie: number; needQie: number; bridgeUrl: string } | null = null;
let refund = "";
let inbox: Inbox | null = null;
let opening = false;
let addressError = "";
/** An order this card started (a wallet payment or a bill address): followed by id until it's done. */
let following: string | null = null;

// ── small helpers ──
const KIND: Record<string, string> = { airtime: "Airtime", data: "Data", electricity: "Electricity", tv: "TV", exam: "Exam PIN" };
const NOUN: Record<string, string> = { phone: "Phone number", meter: "Meter number", smartcard: "Smartcard number", jamb_profile: "JAMB profile code" };
const PRESETS: Record<string, number[]> = { airtime: [200, 500, 1000, 2000, 5000], electricity: [2000, 5000, 10000, 20000] };
const money = (n: number, currency = card?.currency ?? "NGN") => formatCardMoney(n, currency);
const digits = (s: string) => s.replace(/\D/g, "");
const tools = () => Boolean(app.getHostCapabilities()?.serverTools);
const keyFor = (c: BillCard | null) => (c?.payLinkId ? editKeys.get(c.payLinkId) : undefined);
const canEdit = (c: BillCard) => c.stage === "pay" && Boolean(keyFor(c)) && tools();
const isTiles = (kind: string, country: string) => (kind === "airtime" || kind === "data") && country === "NG";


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

const shortAddr = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
const qieText = (n: number) => `${n < 10 ? n.toFixed(3) : n.toFixed(2)} QIE`;
const weiToQie = (wei: string) => Number(BigInt(wei || "0")) / 1e18;

// ── views ──
// Drawn like the app's own pay-link page (/p/<id>) with the app's components (OperatorLogo, Button, Input, QRCode,
// OrderTimeline) in its own theme and fonts (card.css), so the card in a chat is Todoku's bill, not a look-alike.

const logoFile = (url: string | null | undefined) => (url ? url.split("/").pop() ?? null : null);

/** The app's own words for a pay link's time (pay-link-screen.tsx). */
function hoursLeft(iso: string | null): string {
  if (!iso) return "Open";
  const hours = Math.max(0, (new Date(iso).getTime() - Date.now()) / 3_600_000);
  return hours >= 24 ? `${Math.floor(hours / 24)} d left` : hours >= 1 ? `${Math.floor(hours)} h left` : "Closes soon";
}

function eyebrow(c: BillCard): string {
  if (c.stage === "pay") return "Pay this bill";
  if (c.stage === "wallet") return "Waiting for the wallet";
  if (c.stage === "expired" || c.stage === "cancelled") return c.status;
  return c.finished ? c.status : "Paid · on its way";
}

function CopyRow({ label, value, copy, mono = false }: { label: string; value: string; copy: string; mono?: boolean }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex items-center justify-between gap-3 rounded-2xl bg-wash px-4 py-3">
      <div className="min-w-0">
        <p className="text-xs text-muted-foreground">{label}</p>
        <p className={cn("truncate font-semibold", mono && "font-mono text-sm")}>{value}</p>
      </div>
      <Button
        size="sm"
        variant="outline"
        className="shrink-0 bg-background"
        onClick={async () => {
          await navigator.clipboard.writeText(copy).catch(() => undefined);
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        }}
      >
        {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />} {copied ? "Copied" : "Copy"}
      </Button>
    </div>
  );
}

function Chevron({ on }: { on?: boolean }) {
  return <ChevronDown aria-hidden className={cn("size-4 shrink-0 text-muted-foreground transition-transform", on && "rotate-180")} />;
}

function TitleRow({ c, editable }: { c: BillCard; editable: boolean }) {
  const b = currentBiller();
  const name = b?.name ?? c.service.name;
  const typed = draft?.recipient ?? "";
  const title = typed ? (preview?.holder ?? typed) : (c.title ?? c.holder ?? c.recipient);
  // A different biller picked while editing: say it the app's way ("Airtel airtime"); otherwise the bill's own lines.
  const changed = Boolean(b && draft && draft.serviceId !== c.service.id);
  const what = `${name} ${(KIND[c.service.kind] ?? "").toLowerCase()}`.trim();
  const subtitle = changed || typed ? what : (c.subtitle ?? what);
  const verified = typed ? Boolean(preview?.holder) : Boolean(c.holder);
  const logo = <OperatorLogo name={name} logo={b ? logoFile(b.logoUrl) : (c.logo ?? logoFile(c.service.logoUrl))} className="size-12" />;
  const words = (
    <div className="min-w-0 flex-1 text-left">
      <p className="flex items-center gap-1.5 truncate font-semibold tracking-[-0.01em]">
        {title}
        {verified ? <BadgeCheck className="size-4 shrink-0 text-success-ink" aria-label="Checked with the provider" /> : null}
      </p>
      <p className="amount truncate text-sm text-muted-foreground">{subtitle}</p>
    </div>
  );
  return editable ? (
    <button type="button" data-part="biller" aria-expanded={open === "biller"} aria-label="Change the biller" className="flex w-full items-center gap-3 p-5 transition-colors hover:bg-muted/40">
      {logo}
      {words}
      <Chevron on={open === "biller"} />
    </button>
  ) : (
    <div className="flex items-center gap-3 p-5">
      {logo}
      {words}
    </div>
  );
}

function StatusChip({ c }: { c: BillCard }) {
  if (c.stage !== "pay" && c.stage !== "expired" && c.stage !== "cancelled") return null;
  return (
    <span className={cn("mb-1 inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 font-mono text-[11px]", c.stage === "pay" ? "bg-background text-muted-foreground" : "bg-muted text-muted-foreground")}>
      <Clock3 className="size-3" aria-hidden />
      {c.stage === "pay" ? hoursLeft(c.expiresAt) : c.stage === "cancelled" ? "Cancelled" : "Expired"}
    </span>
  );
}

function Parts({ c }: { c: BillCard }) {
  const plan = draft?.plan?.name ?? c.plan;
  const choosesPlan = currentBiller()?.choosesPlan ?? c.service.choosesPlan;
  const note = draft ? draft.note.trim() : (c.note ?? "");
  const chip = (part: Part, label: string, add = false) => (
    <button
      key={part}
      type="button"
      data-part={part}
      aria-expanded={open === part}
      className={cn("inline-flex min-h-9 items-center gap-1 rounded-full border px-3 text-sm font-medium transition-colors", open === part ? "border-foreground bg-foreground text-background" : "border-border bg-card hover:bg-muted", add && open !== part && "text-muted-foreground")}
    >
      {label}
      <ChevronDown aria-hidden className={cn("size-3.5 transition-transform", open === part && "rotate-180")} />
    </button>
  );
  return (
    <div className="flex flex-wrap gap-1.5 border-t border-border px-5 py-3">
      {choosesPlan ? chip("plan", plan ?? "Pick a plan", !plan) : null}
      {c.service.recipientKind in NOUN ? chip("number", NOUN[c.service.recipientKind]) : null}
      {chip("note", note ? `“${note.slice(0, 24)}”` : "Add a note", !note)}
    </div>
  );
}

function AmountRow({ c, editable }: { c: BillCard; editable: boolean }) {
  const choosesPlan = currentBiller()?.choosesPlan ?? c.service.choosesPlan;
  const amount = money(shownAmount());
  const estimate = preview?.qieEstimate;
  const value = <span className="amount font-display text-[3rem] font-semibold leading-none tracking-[-0.055em]">{amount}</span>;
  return (
    <div className="flex items-end justify-between gap-3 border-t border-border bg-background/60 px-5 py-5">
      <div className="min-w-0">
        {editable && !choosesPlan ? (
          <button type="button" data-part="amount" aria-expanded={open === "amount"} aria-label="Change the amount" className="-ml-1 inline-flex items-center gap-1 rounded-2xl px-1 transition-colors hover:bg-muted/60">
            {value}
            <Chevron on={open === "amount"} />
          </button>
        ) : (
          value
        )}
        {estimate ? <p className="amount mt-2 font-mono text-[13px] text-muted-foreground">≈ {estimate.toFixed(estimate < 10 ? 3 : 2)} QIE now</p> : null}
      </div>
      <StatusChip c={c} />
    </div>
  );
}

function Editor({ c }: { c: BillCard }) {
  if (!open || !draft) return null;
  const d = draft;
  const box = (children: ReactNode) => <div className="space-y-3 border-t border-border p-4">{children}</div>;
  if (open === "biller") {
    if (!billers) return box(<Skeleton className="h-24 w-full rounded-2xl" />);
    const country = billers.find((x) => x.serviceId === c.service.id)?.country ?? "NG";
    const same = billers.filter((b) => b.country === country);
    if (isTiles(c.service.kind, country)) {
      return box(
        <>
          <div className="grid grid-cols-4 gap-2">
            {same.map((b) => (
              <button
                key={b.serviceId}
                type="button"
                data-biller={b.serviceId}
                aria-pressed={b.serviceId === d.serviceId}
                className={cn("flex flex-col items-center gap-1.5 rounded-2xl border bg-card p-2.5 text-xs font-semibold transition-colors hover:bg-muted", b.serviceId === d.serviceId ? "border-foreground ring-1 ring-foreground" : "border-border")}
              >
                <OperatorLogo name={b.name} logo={logoFile(b.logoUrl)} className="size-9" />
                <span className="truncate">{b.name}</span>
              </button>
            ))}
          </div>
          <p className="text-sm text-muted-foreground">Ported number? Pick the network it’s on now.</p>
        </>,
      );
    }
    const q = query.trim().toLowerCase();
    const list = same.filter((b) => !q || b.name.toLowerCase().includes(q));
    return box(
      <>
        <SearchBox value={query} label="Search billers" />
        <ul className="max-h-64 space-y-2 overflow-y-auto">
          {list.map((b) => (
            <li key={b.serviceId}>
              <button type="button" data-biller={b.serviceId} aria-pressed={b.serviceId === d.serviceId} className={cn("flex w-full items-center gap-3 rounded-2xl border bg-card px-4 py-3 text-left transition-colors hover:bg-muted", b.serviceId === d.serviceId ? "border-foreground" : "border-border")}>
                <OperatorLogo name={b.name} logo={logoFile(b.logoUrl)} className="size-8" />
                <span className="min-w-0 flex-1 truncate font-semibold">{b.name}</span>
                {b.serviceId === d.serviceId ? <Check className="size-4" /> : null}
              </button>
            </li>
          ))}
          {!list.length ? <li className="py-4 text-center text-sm text-muted-foreground">No biller matches.</li> : null}
        </ul>
      </>,
    );
  }
  if (open === "amount") {
    const min = currentBiller()?.minimumNaira ?? c.service.minNaira;
    const presets = c.currency === "NGN" ? (PRESETS[c.service.kind] ?? []) : [];
    const value = d.amount ?? c.amountNaira;
    const problem = preview?.problem ?? null;
    return box(
      <>
        <label className="flex items-baseline gap-1 font-display font-semibold tracking-[-0.05em]">
          <span className="text-3xl text-second">{money(0).replace(/[\d.,\s]+$/, "")}</span>
          <input
            data-amount
            inputMode="decimal"
            autoComplete="off"
            aria-label="Amount"
            value={d.amount === null ? "" : String(d.amount)}
            onChange={(e) => typeAmount(e.target.value)}
            className="amount w-full min-w-0 bg-transparent text-5xl outline-none placeholder:text-muted-foreground/30"
            placeholder={String(c.amountNaira)}
          />
        </label>
        {presets.length ? (
          <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${presets.length}, minmax(0, 1fr))` }}>
            {presets.map((preset) => (
              <button
                key={preset}
                type="button"
                data-preset={preset}
                aria-pressed={value === preset}
                className={cn("amount min-h-11 rounded-full border px-1 py-2.5 text-[13px] font-semibold transition-colors", value === preset ? "border-foreground bg-foreground text-background" : "border-border bg-card hover:bg-muted")}
              >
                {money(preset)}
              </button>
            ))}
          </div>
        ) : null}
        <p className={cn("w-fit rounded-full px-3 py-1 text-sm", problem ? "bg-danger-surface text-destructive" : "text-muted-foreground")}>{problem ?? (min ? `From ${money(min)}` : "")}</p>
      </>,
    );
  }
  if (open === "plan") {
    const plans = plansFor.get(d.serviceId);
    if (!plans) return box(<Skeleton className="h-[68px] w-full rounded-2xl" />);
    const q = query.trim().toLowerCase();
    const list = plans.filter((p) => !q || p.name.toLowerCase().includes(q));
    const chosen = d.plan?.planCode;
    return box(
      <>
        {moved && !d.plan ? <p className="rounded-2xl bg-butter/60 px-3 py-2.5 text-sm">{moved}</p> : null}
        <SearchBox value={query} label="Search plans" />
        <ul className="max-h-72 space-y-2 overflow-y-auto">
          {list.map((p) => (
            <li key={p.planCode}>
              <button type="button" data-plan={p.planCode} aria-pressed={chosen ? p.planCode === chosen : p.name === c.plan} className={cn("flex w-full items-center gap-3 rounded-2xl border bg-card px-4 py-3 text-left transition-colors hover:bg-muted", (chosen ? p.planCode === chosen : p.name === c.plan) ? "border-foreground" : "border-border")}>
                <span className="amount min-w-0 flex-1 truncate font-display text-lg font-semibold tracking-[-0.04em]">{p.name}</span>
                <span className="amount shrink-0 font-semibold">{money(p.amountNaira)}</span>
              </button>
            </li>
          ))}
          {!list.length ? <li className="py-4 text-center text-sm text-muted-foreground">No plan matches.</li> : null}
        </ul>
      </>,
    );
  }
  if (open === "number") {
    const kind = c.service.recipientKind;
    return box(
      <>
        <label className="block space-y-2">
          <span className="px-1 font-mono text-[11px] uppercase tracking-[0.08em] text-muted-foreground">{NOUN[kind] ?? "Number"}</span>
          <input
            data-recipient
            inputMode="numeric"
            autoComplete="off"
            value={d.recipient}
            onChange={(e) => typeRecipient(e.target.value)}
            placeholder={`Keep ${c.recipient}`}
            className="amount h-[4.5rem] w-full rounded-[22px] border border-border bg-card px-5 font-display text-[1.75rem] font-semibold tracking-[-0.03em] outline-none transition-shadow placeholder:text-base placeholder:font-normal placeholder:tracking-normal placeholder:text-muted-foreground focus-visible:ring-[3px] focus-visible:ring-ring/40"
          />
        </label>
        {moved && c.service.kind === "airtime" ? <p className="rounded-2xl bg-butter/60 px-3 py-2.5 text-sm">{moved}</p> : null}
        {preview?.holder ? (
          <p className="flex items-center gap-1.5 text-sm font-semibold text-success-ink">
            <BadgeCheck className="size-4" /> {preview.holder}
          </p>
        ) : preview?.checkProblem ? (
          <FormError>{preview.checkProblem}</FormError>
        ) : null}
      </>,
    );
  }
  return box(
    <label className="block space-y-1.5">
      <span className="text-sm font-semibold">Note to the payer</span>
      <Input data-note maxLength={80} autoComplete="off" value={d.note} onChange={(e) => typeNote(e.target.value)} placeholder="Optional" />
    </label>,
  );
}

function SearchBox({ value, label }: { value: string; label: string }) {
  return (
    <div className="relative">
      <Search className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
      <input
        data-search
        aria-label={label}
        placeholder={label}
        value={value}
        onChange={(e) => {
          query = e.target.value;
          render();
        }}
        className="h-11 w-full rounded-full border border-border bg-card pl-10 pr-4 text-[15px] outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40"
      />
    </div>
  );
}

function DirtyBar() {
  return (
    <div role="status" className="flex items-center gap-2 rounded-full bg-card py-1.5 pl-4 pr-1.5 shadow-[0_8px_24px_-12px_rgba(0,0,0,0.35)] ring-1 ring-border">
      <span className="flex flex-1 items-center gap-2 text-sm text-muted-foreground">
        <span aria-hidden className="size-2 rounded-full bg-live" />
        Edited
      </span>
      <Button data-act="reset" variant="outline" size="sm" disabled={saving}>
        Reset
      </Button>
      <Button data-act="update" size="sm" loading={saving}>
        Update link
      </Button>
    </div>
  );
}

function WalletPanel({ c }: { c: BillCard }) {
  const amount = money(c.amountNaira);
  if (!config?.reownProjectId || !tools()) {
    return <p className="rounded-[22px] bg-muted px-4 py-3 text-center text-sm text-muted-foreground">Wallets can’t connect inside this app. Send QIE to the bill’s own address, or open the pay page.</p>;
  }
  if (!me) {
    return (
      <div className="flex flex-col items-center gap-3 rounded-3xl border border-border bg-card p-4">
        {wcUri ? <QRCode value={wcUri} size={196} errorCorrection="M" aria-label="QR code to connect your wallet" /> : <Skeleton className="size-[196px] rounded-2xl" />}
        <p className="text-center text-sm text-muted-foreground">Scan with your phone’s wallet app: MetaMask, Trust, or any WalletConnect wallet. Then approve the connection.</p>
        {connectError ? <FormError>{connectError}</FormError> : null}
        <div className="flex gap-2">
          {connectError ? (
            <Button data-act="connect" variant="outline" size="sm">
              New code
            </Button>
          ) : (
            <Button data-act="copy-wc" variant="outline" size="sm" disabled={!wcUri}>
              <Copy className="size-3.5" /> Copy code
            </Button>
          )}
          <Button data-act="cancel-connect" variant="outline" size="sm">
            Cancel
          </Button>
        </div>
      </div>
    );
  }
  const busy: Record<string, string> = {
    pricing: "Getting today’s price…",
    adding: `Approve adding QIE in ${me.name}`,
    approve: `Approve the payment in ${me.name}`,
    sent: "Sent. Waiting for QIE to confirm it…",
  };
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-3 rounded-2xl bg-wash px-4 py-3">
        {me.icon ? <img src={me.icon} alt="" className="size-8 shrink-0 rounded-lg" /> : <Wallet className="size-5 shrink-0" />}
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold">{me.name}</p>
          <p className="truncate font-mono text-xs text-muted-foreground">{shortAddr(me.address)}</p>
        </div>
        <Button data-act="disconnect" variant="outline" size="sm" className="bg-background" disabled={Boolean(paying)}>
          Disconnect
        </Button>
      </div>
      {short ? (
        <div role="alert" className="space-y-2 rounded-2xl bg-butter/60 px-4 py-3 text-sm">
          <p>
            This wallet has {qieText(short.haveQie)}. The bill needs up to {qieText(short.needQie)} (the rest comes back).
          </p>
          <Button data-act="bridge" size="sm">
            Bring QIE in
          </Button>
        </div>
      ) : null}
      <Button data-act="pay-wallet" size="lg" className="w-full" loading={Boolean(paying)} disabled={Boolean(paying)}>
        {paying ? busy[paying] : `Pay ${amount}`}
      </Button>
      {payError ? <FormError>{payError}</FormError> : null}
    </div>
  );
}

function SendPanel() {
  const now = useNow(1_000);
  if (!tools()) return <p className="rounded-[22px] bg-muted px-4 py-3 text-center text-sm text-muted-foreground">Open the pay page to get this bill’s own address.</p>;
  if (!inbox) {
    return (
      <div className="space-y-3">
        <label className="block space-y-1.5">
          <span className="text-sm font-semibold">Where should a refund go?</span>
          <Input data-refund value={refund} onChange={(e) => typeRefund(e.target.value)} placeholder="0x… your wallet on QIE" autoComplete="off" spellCheck={false} className="font-mono text-sm" />
          <span className="block text-xs text-muted-foreground">Your own wallet. Paying from an exchange? Use your wallet’s address, not the exchange’s.</span>
        </label>
        <Button data-act="open-address" size="lg" className="w-full" loading={opening}>
          Show the address <ArrowRight className="size-4" />
        </Button>
        {addressError ? <FormError>{addressError}</FormError> : null}
      </div>
    );
  }
  const send = BigInt(inbox.sendWei);
  const received = BigInt(inbox.receivedWei || "0");
  const left = Math.max(0, Math.floor((new Date(inbox.expiresAt).getTime() - now) / 1000));
  return (
    <div className="space-y-4">
      <div className="flex flex-col items-center gap-3 rounded-3xl border border-border bg-card p-4">
        {/* Todoku's page for this address: it adds QIE to a wallet that lacks it (no QR can), then pays. */}
        <QRCode value={inbox.scanUrl ?? inbox.paymentUri} size={196} errorCorrection="M" aria-label="QR code that opens this bill’s payment page on a phone" />
        <p className="text-center text-xs text-muted-foreground">
          Scan with your phone’s camera or wallet app. It opens this bill in your wallet, adds the QIE network if it’s missing, and pays. Or copy below.
        </p>
      </div>
      <CopyRow label="Send exactly" value={`${formatToken(send, 18, 4)} QIE`} copy={formatToken(send, 18, 6).replaceAll(",", "")} />
      <CopyRow label="To this address" value={shortAddr(inbox.address)} copy={inbox.address} mono />
      <p className="rounded-2xl bg-butter/60 px-3 py-2 text-sm">
        <span className="font-semibold">QIE network only</span> (chain {config?.chain.id ?? 1990}). Sending more is fine: the rest comes back.
      </p>
      <div role="status" className="flex items-center gap-2 rounded-2xl border border-border px-3 py-3 text-sm">
        <Loader2 className="size-4 shrink-0 animate-spin" />
        <span className="flex-1">
          {received > 0n && received < send
            ? `Received ${formatToken(received, 18, 4)} of ${formatToken(send, 18, 4)} QIE. Send ${formatToken(send - received, 18, 4)} more.`
            : received >= send
              ? "Received. Paying the bill…"
              : "Watching for your QIE…"}
        </span>
        <span className="amount shrink-0 font-mono text-xs text-muted-foreground">
          {Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")}
        </span>
      </div>
      <p className="text-center text-xs text-muted-foreground">
        If it can’t pay the bill, it goes back to <span className="font-mono">{shortAddr(inbox.refundTo)}</span>. Nobody else can move it.
      </p>
    </div>
  );
}

function PayArea({ c, dim }: { c: BillCard; dim: boolean }) {
  if (dim) return <p className="rounded-[22px] bg-muted px-4 py-3 text-center text-sm text-muted-foreground">Update the link to pay the new bill.</p>;
  if (sending) {
    return (
      <div className="space-y-3">
        <SendPanel />
        <Button data-act="back-pay" variant="outline" size="lg" className="w-full bg-card">
          <Wallet className="size-4" /> Pay from your wallet instead
        </Button>
      </div>
    );
  }
  return (
    <div className="space-y-2.5">
      {me || connecting ? (
        <WalletPanel c={c} />
      ) : (
        <Button data-act="pay" size="lg" className="w-full">
          Pay {money(c.amountNaira)}
        </Button>
      )}
      <Button data-act="send-qie" variant="outline" size="lg" className="h-auto min-h-12 w-full whitespace-normal bg-card py-3 text-center">
        <QrCode className="size-4" /> Send QIE from any wallet or an exchange
      </Button>
      <Button data-act="open" variant="outline" size="sm" className="mx-auto flex bg-card">
        Open Todoku’s pay page <ArrowUpRight className="size-3.5" />
      </Button>
    </div>
  );
}

function PaidSection({ c }: { c: BillCard }) {
  const refund = c.stage === "refunding" || c.stage === "refunded";
  return (
    <section className={cn("flex items-center gap-3 rounded-[24px] p-4", refund ? "bg-refund-surface" : c.stage === "review" ? "bg-warning" : "bg-mint")} role="status">
      {c.stage === "delivered" ? <BadgeCheck className="size-5 shrink-0 text-success-ink" /> : refund ? <RotateCcw className="size-5 shrink-0 text-refund" /> : <Loader2 className="size-5 shrink-0 animate-spin" />}
      <p className="min-w-0 flex-1 text-sm">
        <span className="font-semibold">{c.status}</span>
        {c.detail ? <span className="block text-muted-foreground">{c.detail}</span> : null}
      </p>
      {c.receiptUrl && c.stage !== "wallet" ? (
        <Button data-act="receipt" variant="outline" size="sm" className="bg-background">
          Receipt <ArrowUpRight className="size-3.5" />
        </Button>
      ) : null}
    </section>
  );
}

function CancelConfirm() {
  return (
    <section role="alertdialog" aria-label="Cancel this pay link" className="space-y-3 rounded-[24px] bg-muted p-4">
      <p className="text-sm">
        <span className="font-semibold">Cancel this pay link?</span> Nobody will be able to pay it. You can always ask for a new one.
      </p>
      {editError ? <FormError>{editError}</FormError> : null}
      <div className="flex gap-2">
        <Button data-act="cancel-yes" variant="destructive" loading={saving}>
          Yes, cancel it
        </Button>
        <Button data-act="cancel-no" variant="outline" className="bg-background" disabled={saving}>
          Keep it
        </Button>
      </div>
    </section>
  );
}

function BillView() {
  if (failure) {
    return (
      <Frame>
        <p className="rounded-[22px] bg-danger-surface px-4 py-3 text-sm text-destructive" role="alert">
          {failure}
        </p>
      </Frame>
    );
  }
  if (!card) {
    return (
      <Frame>
        <Skeleton className="h-3 w-28 rounded-full" />
        <Skeleton className="h-[9.5rem] w-full rounded-[30px]" />
        <Skeleton className="h-14 w-full rounded-full" />
      </Frame>
    );
  }
  const c = card;
  const editable = canEdit(c);
  const dirty = editable && isDirty();
  const note = !editable && c.note ? c.note : null;
  return (
    <Frame>
      <header className="space-y-3">
        <div className="flex min-h-9 items-center justify-between gap-3 pl-1">
          <p className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.08em] text-muted-foreground">
            <span>{eyebrow(c)}</span>
            {c.testMode ? (
              <span className="rounded-full bg-butter px-2 py-0.5 text-[10px] text-foreground" title="Bills go through VTpass’s test system until live access opens. Your QIE and the escrow are real, on QIE mainnet.">
                Test bills
              </span>
            ) : null}
            {flash ? <span className="text-success-ink normal-case tracking-normal">{flash}</span> : null}
          </p>
          {editable && !confirmingCancel && !dirty ? (
            <Button data-act="cancel-ask" variant="outline" size="sm" className="shrink-0 bg-card text-muted-foreground">
              <X className="size-3.5" /> Cancel link
            </Button>
          ) : null}
        </div>
        {note ? <p className="w-fit max-w-full rounded-[22px] rounded-tl-md bg-card px-4 py-3 text-[15px] shadow-sm ring-1 ring-border">{note}</p> : null}
      </header>

      <section className="overflow-hidden rounded-[30px] border border-border bg-card">
        <TitleRow c={c} editable={editable} />
        {editable ? <Parts c={c} /> : null}
        <AmountRow c={c} editable={editable} />
        {editable ? <Editor c={c} /> : null}
      </section>

      {editError && !confirmingCancel ? <FormError>{editError}</FormError> : null}
      {dirty ? <DirtyBar /> : null}

      {c.stage === "pay" ? (
        confirmingCancel ? (
          <CancelConfirm />
        ) : (
          <PayArea c={c} dim={dirty} />
        )
      ) : c.stage === "expired" || c.stage === "cancelled" ? (
        <p className="rounded-[22px] bg-muted px-4 py-3 text-center text-sm text-muted-foreground">
          {c.stage === "cancelled" ? "This link was cancelled. Nothing to pay." : "This link has expired. Ask for a new one."}
        </p>
      ) : (
        <>
          <PaidSection c={c} />
          {c.timeline?.length ? (
            <section className="rounded-[24px] border border-border bg-card p-5">
              <OrderTimeline steps={c.timeline} />
            </section>
          ) : null}
        </>
      )}

      <p className="flex items-start gap-2 border-t border-border px-1 pt-3 text-sm text-muted-foreground">
        <ShieldCheck className="mt-0.5 size-4 shrink-0 text-success-ink" />
        Held in an escrow on QIE until it arrives. If it doesn’t, the money goes back to whoever paid.
      </p>
    </Frame>
  );
}

/** The card's own box, so it reads as Todoku's card and not as part of the chat: the app's page colour, framed. */
function Frame({ children }: { children: ReactNode }) {
  return (
    <div className="p-px">
      <article className="space-y-4 rounded-[32px] border border-border bg-background p-4">{children}</article>
    </div>
  );
}

const reactRoot = createRoot(root);
function render(): void {
  reactRoot.render(<BillView />);
}

function showError(text: string): void {
  failure = text;
  render();
}

// ── typing ──
function typeAmount(value: string): void {
  if (!draft) return;
  const clean = value.replace(",", ".").replace(/[^\d.]/g, "");
  draft.amount = clean ? Number(clean) : null;
  render();
  schedulePrice();
}
function typeRecipient(value: string): void {
  if (!draft) return;
  draft.recipient = digits(value);
  moved = "";
  if (preview) preview = { ...preview, holder: null, checkProblem: null, network: null };
  render();
  schedulePrice(500);
}
function typeNote(value: string): void {
  if (!draft) return;
  draft.note = value;
  render();
}
function typeRefund(value: string): void {
  refund = value.trim();
  addressError = "";
  render();
}

async function show(next: BillCard): Promise<void> {
  failure = "";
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
    sending = false;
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
  render();
  if ((changedLink || !preview) && canEdit(next)) schedulePrice(0);
  // Let the model know how it ended, once, so the next turn can say "it arrived" without asking again.
  if (next.finished && told !== next.status) {
    told = next.status;
    tellModel(`Todoku card: ${next.service.name}, ${money(next.amountNaira)}: ${next.status}.`);
  }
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
  // Once paid, follow the order itself: its card carries the app's own timeline.
  const paidOrder = card.stage !== "pay" && card.orderId ? card.orderId : null;
  const args = following ? { orderId: following } : paidOrder ? { orderId: paidOrder } : card.payLinkId ? { payLinkId: card.payLinkId } : card.orderId ? { orderId: card.orderId } : null;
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
  render();
  try {
    const wallet = await loadWallet();
    me = await wallet.connect(
      config,
      (uri) => {
        wcUri = uri;
        if (connecting) render();
      },
      walletGone,
    );
    connecting = false;
    wcUri = "";
    refund ||= me.address;
    render();
    tellModel(`The person connected the wallet ${me.address} in the Todoku card.`);
  } catch (error) {
    if (!connecting) return;
    connecting = false;
    wcUri = "";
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
  fastSince = Date.now();
  render();
  schedule();
  tellModel(`The person opened this bill's own QIE address in the Todoku card: send ${qieText(weiToQie(inbox.sendWei))} to ${inbox.address} on QIE (anything it can't use goes back to ${to}).`);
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
  const act = target.closest<HTMLElement>("[data-act]")?.dataset.act;
  if (!act) return;
  if (act === "pay" || act === "connect") return void connectWallet();
  if (act === "send-qie") {
    sending = true;
    if (me && !refund) refund = me.address;
    return render();
  }
  if (act === "back-pay") {
    sending = false;
    return render();
  }
  if (act === "cancel-connect") {
    connecting = false;
    wcUri = "";
    return render();
  }
  if (act === "copy-wc" && wcUri) {
    await navigator.clipboard.writeText(wcUri).catch(() => {});
    flash = "Code copied";
    render();
    setTimeout(() => {
      flash = "";
      render();
    }, 1600);
    return;
  }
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
  if (act === "open" && card.payUrl) {
    fastSince = Date.now();
    schedule();
    const opened = await app.openLink({ url: card.payUrl }).catch(() => ({ isError: true }));
    if (opened.isError) {
      await navigator.clipboard.writeText(card.payUrl).catch(() => {});
      flash = "Link copied";
      render();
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
  // Todoku's dark mode is a class on the page; its own fonts and colours stay (they are the app's look).
  if (context.theme) {
    applyDocumentTheme(context.theme);
    document.documentElement.classList.toggle("dark", context.theme === "dark");
  }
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
