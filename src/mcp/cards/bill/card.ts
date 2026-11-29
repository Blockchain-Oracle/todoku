/**
 * The Todoku bill card: an MCP App (io.modelcontextprotocol/ui) that hosts such as Claude and ChatGPT draw in the chat
 * when `quote` or `order_status` answers. It shows the bill, a QR of the pay link and an Open to pay button, lets the
 * person who asked change the amount, number, plan or note before anyone pays (Edit), and keeps itself current by
 * calling `order_status` through the host until the bill is delivered or refunded. It never touches a wallet: paying
 * happens on Todoku's pay page.
 *
 * Bundled into one HTML string by scripts/build-widget.mjs (into src/mcp/generated).
 */
import { App, applyDocumentTheme, applyHostFonts, applyHostStyleVariables } from "@modelcontextprotocol/ext-apps";
import QRCode from "qrcode";

import { type BillCard, EDIT_KEY_META, formatCardMoney } from "@/mcp/bill-card";

type Plan = { planCode: string; name: string; amountNaira: number };

const root = document.getElementById("root")!;
const app = new App({ name: "todoku-bill-card", version: "1.1.0" }, {}, { autoResize: true });

let card: BillCard | null = null;
let qrFor = "";
let qrSvg = "";
let timer: ReturnType<typeof setTimeout> | undefined;
/** When fast polling (every few seconds) began; pressing Open to pay starts it again. */
let fastSince = Date.now();
let told = "";
/** Edit mode: the form replaces the QR until the change is saved or cancelled. */
let editing = false;
let saving = false;
let editError = "";
let plans: Plan[] | null = null;
let flash = "";
/** Asking "Cancel this pay link?" before doing it. */
let confirmingCancel = false;
/** Edit keys this chat received (from quote or update_bill), by pay link. */
const editKeys = new Map<string, string>();

function keepEditKey(result: { _meta?: Record<string, unknown> }, next: BillCard | null): void {
  const key = result._meta?.[EDIT_KEY_META];
  if (typeof key === "string" && next?.payLinkId) editKeys.set(next.payLinkId, key);
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const KIND: Record<string, string> = { airtime: "Airtime", data: "Data", electricity: "Electricity", tv: "TV", exam: "Exam PIN" };
const NOUN: Record<string, string> = { phone: "Phone number", meter: "Meter number", smartcard: "Smartcard number", jamb_profile: "JAMB profile code" };
const PRESETS: Record<string, number[]> = { airtime: [200, 500, 1000, 2000, 5000], electricity: [2000, 5000, 10000, 20000] };
/** Money in the card's own currency (naira, or shillings and cedis for airtime abroad). */
const naira = (n: number, currency = card?.currency ?? "NGN") => formatCardMoney(n, currency);
const digits = (s: string) => s.replace(/\D/g, "");

const MARK =
  '<svg class="mark" viewBox="0 0 32 32" role="img" aria-label="Todoku"><rect width="32" height="32" rx="8" fill="#161617"/>' +
  '<path d="M12.6 9.5h3v3.6h3.9v2.9h-3.9v5.3c0 .8.4 1.2 1.2 1.2h2.7v2.9h-3.3c-2.4 0-3.6-1.2-3.6-3.6V16h-2.1v-2.9h2.1z" fill="#f2efe9"/>' +
  '<circle cx="21.6" cy="10.4" r="2.5" fill="#ff5a1f"/></svg>';

const TICK = '<span class="tick" aria-hidden="true"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></span>';
const CROSS = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
const PEN = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16v4z"/><path d="M13.5 6.5l4 4"/></svg>';

const canEdit = (c: BillCard) => c.stage === "pay" && Boolean(c.payLinkId && editKeys.has(c.payLinkId)) && Boolean(app.getHostCapabilities()?.serverTools);

/** The three steps, and which one is happening, for each stage. */
function steps(c: BillCard): string {
  const refund = c.stage === "refunding" || c.stage === "refunded";
  const labels = [c.stage === "wallet" ? "Sign" : "Pay", "Paid", refund ? (c.stage === "refunded" ? "Refunded" : "Refunding") : "Delivered"];
  const at = { pay: 0, wallet: 0, delivering: 2, review: 2, refunding: 2, delivered: 3, refunded: 3, expired: -1, cancelled: -1 }[c.stage];
  return `<ol class="steps">${labels
    .map((label, i) => `<li class="${at < 0 ? "" : i < at ? "done" : i === at ? "now" : ""}">${label}</li>`)
    .join("")}</ol>`;
}

function tone(c: BillCard): string {
  if (c.stage === "delivered") return "ok";
  if (c.stage === "refunding" || c.stage === "refunded") return "refund";
  if (c.stage === "review") return "slow";
  if (c.stage === "expired" || c.stage === "cancelled") return "";
  return "live";
}

function payBlock(c: BillCard): string {
  if (c.stage !== "pay" || !c.payUrl) return "";
  return `<section class="pay">
      <div class="qr" role="img" aria-label="QR code of the pay link">${qrSvg}</div>
      <div class="pay-side">
        <p>Scan with your phone, or open it here. You pay with QIE in your own wallet.</p>
        <div class="actions">
          <button class="primary" data-act="open">Open to pay</button>
          <button class="ghost" data-act="copy">Copy link</button>
        </div>
        <div class="link" id="link" hidden>${esc(c.payUrl)}</div>
      </div>
    </section>`;
}

function editBlock(c: BillCard): string {
  const s = c.service;
  const amount = s.choosesPlan
    ? `<label class="field"><span>Plan</span>${
        plans
          ? `<select name="plan"><option value="" selected>Keep ${esc(c.plan ?? "the current plan")}</option>${plans
              .map((p) => `<option value="${esc(p.planCode)}">${esc(p.name)} · ${naira(p.amountNaira)}</option>`)
              .join("")}</select>`
          : `<select name="plan" disabled><option>Loading plans…</option></select>`
      }</label>`
    : `<label class="field"><span>Amount</span><div class="money"><b>${esc(formatCardMoney(0, c.currency).replace(/[\d.,\s]+$/, ""))}</b><input name="amount" inputmode="decimal" autocomplete="off" value="${c.amountNaira}" aria-label="Amount in naira"></div></label>
       <div class="chips">${(c.currency === "NGN" ? (PRESETS[s.kind] ?? []) : [])
         .map((v) => `<button type="button" class="chip${v === c.amountNaira ? " on" : ""}" data-amount="${v}">${naira(v)}</button>`)
         .join("")}</div>`;
  const number =
    s.recipientKind in NOUN
      ? `<label class="field"><span>${NOUN[s.recipientKind]}</span><input name="recipient" inputmode="numeric" autocomplete="off" placeholder="Keep ${esc(c.recipient)}"></label>`
      : "";
  return `<form class="edit" id="edit" novalidate>
      ${amount}${number}
      <label class="field"><span>Note to the payer</span><input name="note" maxlength="80" autocomplete="off" value="${esc(c.note ?? "")}" placeholder="Optional"></label>
      <p class="form-error" role="alert">${esc(editError)}</p>
      <div class="actions">
        <button class="primary" type="submit"${saving ? " disabled" : ""}>${saving ? "Updating…" : "Update bill"}</button>
        <button class="ghost" type="button" data-act="back"${saving ? " disabled" : ""}>Back</button>
      </div>
      <p class="hint">A fresh link replaces this one, checked again with the provider. The old link stops working.</p>
    </form>`;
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
  const monogram = `<div class="mono" aria-hidden="true">${esc(c.service.name.slice(0, 1))}</div>`;
  const logo = c.service.logoUrl ? `<img class="logo" src="${esc(c.service.logoUrl)}" alt="">` : monogram;
  const sub = [c.recipient, c.holder].filter(Boolean).join(" · ");
  const edit =
    canEdit(c) && !editing && !confirmingCancel
      ? `<span class="tools"><button class="text-btn" data-act="edit">${PEN}Edit</button><button class="text-btn" data-act="cancel-ask">${CROSS}Cancel</button></span>`
      : "";
  const receipt = c.receiptUrl && c.stage !== "wallet" ? `<div class="actions"><button class="${c.finished ? "primary" : "ghost"}" data-act="receipt">View receipt</button></div>` : "";
  root.innerHTML = `<article class="card ${tone(c)}">
      <header class="head">${logo}<div class="who"><div class="name">${esc(c.service.name)}<span class="kind">${esc(KIND[c.service.kind] ?? "")}</span></div><div class="sub">${esc(sub)}</div></div>${MARK}</header>
      <div><div class="amount">${naira(c.amountNaira)}</div>${c.plan ? `<div class="plan">${esc(c.plan)}</div>` : ""}</div>
      ${c.note && !editing ? `<p class="note">“${esc(c.note)}”</p>` : ""}
      ${editing ? "" : steps(c)}
      <div class="status">${c.stage === "delivered" ? TICK : ""}<span class="pill">${c.stage === "delivered" ? "" : "<i></i>"}${esc(editing ? "Editing the bill" : c.status)}</span>${c.detail && !editing ? `<span class="detail">${esc(c.detail)}</span>` : ""}${flash ? `<span class="flash">${esc(flash)}</span>` : ""}${edit}</div>
      ${editing ? editBlock(c) : confirmingCancel ? cancelBlock() : payBlock(c)}${receipt}
    </article>`;
  // A host that blocks our images still gets a tidy tile.
  root.querySelector("img.logo")?.addEventListener("error", (event) => {
    (event.target as HTMLElement).outerHTML = monogram;
  });
}

async function show(next: BillCard): Promise<void> {
  // While the form or the cancel question is open, a status check only matters if someone paid meanwhile.
  if ((editing || confirmingCancel) && next.stage === "pay") {
    card = next;
    return;
  }
  editing = false;
  confirmingCancel = false;
  card = next;
  if (next.stage === "pay" && next.payUrl && qrFor !== next.payUrl) {
    qrSvg = await QRCode.toString(next.payUrl, { type: "svg", margin: 0, errorCorrectionLevel: "M", color: { dark: "#161617", light: "#ffffff" } });
    qrFor = next.payUrl;
  }
  render();
  // Let the model know how it ended, once, so the next turn can say "it arrived" without asking again.
  if (next.finished && told !== next.status) {
    told = next.status;
    tellModel(`Todoku card: ${next.service.name}, ${naira(next.amountNaira)}: ${next.status}.`);
  }
}

function tellModel(text: string): void {
  app.updateModelContext({ content: [{ type: "text", text }] }).catch(() => {});
}

function showError(text: string): void {
  root.innerHTML = `<article class="card"><header class="head"><div class="who"><div class="name">Todoku</div><div class="sub error">${esc(text)}</div></div>${MARK}</header></article>`;
}

function asCard(value: unknown): BillCard | null {
  const v = value as Partial<BillCard> | null | undefined;
  return v && v.kind === "bill_card" ? (v as BillCard) : null;
}

/** A tool error's words, without the machine code in front ("bad_request: …"). */
function errorText(result: { content?: { type: string; text?: string }[] }): string {
  const text = result.content?.find((part) => part.type === "text")?.text ?? "That didn’t work. Try again.";
  return text.replace(/^[a-z_]+:\s*/, "").slice(0, 200);
}

/** Fast while someone is likely paying, slower after, and never once it's over. */
function schedule(): void {
  clearTimeout(timer);
  if (!card || card.finished || !app.getHostCapabilities()?.serverTools) return;
  const age = Date.now() - fastSince;
  const delay = age < 3 * 60_000 ? 6_000 : age < 20 * 60_000 ? 15_000 : age < 2 * 3_600_000 ? 45_000 : null;
  if (delay !== null) timer = setTimeout(poll, delay);
}

async function poll(): Promise<void> {
  if (!card) return;
  const args = card.payLinkId ? { payLinkId: card.payLinkId } : card.orderId ? { orderId: card.orderId } : null;
  if (!args) return;
  try {
    const result = await app.callServerTool({ name: "order_status", arguments: args });
    const next = asCard(result.structuredContent);
    if (next) await show(next);
  } catch {
    // A missed check is fine; the next one catches up.
  }
  schedule();
}

async function startEditing(): Promise<void> {
  if (!card) return;
  editing = true;
  editError = "";
  flash = "";
  render();
  (root.querySelector<HTMLInputElement>('[name="amount"]') ?? root.querySelector<HTMLInputElement>('[name="recipient"]'))?.focus();
  if (card.service.choosesPlan && !plans) {
    try {
      const result = await app.callServerTool({ name: "list_services", arguments: { serviceId: card.service.id } });
      const list = (result.structuredContent as { plans?: Plan[] } | undefined)?.plans;
      plans = Array.isArray(list) ? list : [];
    } catch {
      plans = [];
    }
    if (editing) render();
  }
}

/** Reads the form, checks it the way the server will, and asks for a fresh link. */
async function saveEdit(form: HTMLFormElement): Promise<void> {
  const editKey = card?.payLinkId ? editKeys.get(card.payLinkId) : undefined;
  if (!card || saving || !card.payLinkId || !editKey) return;
  const c = card;
  const data = new FormData(form);
  const args: Record<string, unknown> = { payLinkId: c.payLinkId, editKey };
  let changed = false;

  const amountText = String(data.get("amount") ?? "").replace(/[^\d.]/g, "");
  if (!c.service.choosesPlan && amountText) {
    const amount = Number(amountText);
    if (!Number.isFinite(amount) || amount <= 0) return fail("Enter an amount in naira.");
    if (c.service.minNaira && amount < c.service.minNaira) return fail(`The least ${c.service.name} takes is ${naira(c.service.minNaira)}.`);
    if (amount !== c.amountNaira) {
      args.amountNaira = amount;
      changed = true;
    }
  }
  // Only a plan the person actually picked; "Keep …" sends nothing.
  const plan = String(data.get("plan") ?? "");
  if (c.service.choosesPlan && plan && plans?.some((p) => p.planCode === plan)) {
    args.planCode = plan;
    changed = true;
  }
  const number = digits(String(data.get("recipient") ?? ""));
  if (number) {
    const kind = c.service.recipientKind;
    const ok =
      kind === "phone" ? /^(0\d{10}|234\d{10})$/.test(number) : kind === "meter" ? /^\d{10,13}$/.test(number) : kind === "smartcard" ? /^\d{10,12}$/.test(number) : number.length >= 6;
    if (!ok) return fail(`That doesn’t look like a full ${NOUN[kind]?.toLowerCase() ?? "number"}.`);
    args.recipient = number;
    changed = true;
  }
  const note = String(data.get("note") ?? "").trim();
  if (note !== (c.note ?? "")) {
    args.note = note || null;
    changed = true;
  }
  if (!changed) {
    editing = false;
    render();
    return;
  }

  saving = true;
  editError = "";
  render();
  try {
    const result = await app.callServerTool({ name: "update_bill", arguments: args });
    const next = asCard(result.structuredContent);
    keepEditKey(result, next);
    saving = false;
    if (result.isError || !next) return fail(errorText(result));
    editing = false;
    flash = "Updated";
    fastSince = Date.now();
    await show(next);
    setTimeout(() => {
      flash = "";
      if (!editing) render();
    }, 2400);
    tellModel(
      `The person changed the bill in the Todoku card. It is now ${next.service.name} ${KIND[next.service.kind] ?? ""}, ${next.recipient}${next.plan ? `, ${next.plan}` : ""}: ${naira(next.amountNaira)}. New pay link: ${next.payUrl} (the old link no longer works; follow it with order_status { payLinkId: "${next.payLinkId}" }).`,
    );
    schedule();
  } catch {
    saving = false;
    fail("Couldn’t reach Todoku. Try again.");
  }

  function fail(message: string): void {
    editError = message;
    saving = false;
    render();
  }
}

root.addEventListener("click", async (event) => {
  const target = event.target as HTMLElement;
  const chip = target.closest<HTMLElement>("[data-amount]");
  if (chip) {
    const input = root.querySelector<HTMLInputElement>('[name="amount"]');
    if (input) input.value = chip.dataset.amount ?? "";
    root.querySelectorAll(".chip").forEach((el) => el.classList.toggle("on", el === chip));
    return;
  }
  const act = target.closest<HTMLElement>("[data-act]")?.dataset.act;
  if (!card || !act) return;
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
  } else if (act === "edit") {
    await startEditing();
  } else if (act === "back") {
    editing = false;
    editError = "";
    render();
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

/** Calls the link off (the server refuses if it's paid or someone is paying right now). */
async function cancelLink(): Promise<void> {
  const editKey = card?.payLinkId ? editKeys.get(card.payLinkId) : undefined;
  if (!card || saving || !card.payLinkId || !editKey) return;
  saving = true;
  editError = "";
  render();
  try {
    const result = await app.callServerTool({ name: "cancel_bill", arguments: { payLinkId: card.payLinkId, editKey } });
    const next = asCard(result.structuredContent);
    saving = false;
    if (result.isError || !next) {
      editError = errorText(result);
      render();
      return;
    }
    confirmingCancel = false;
    await show(next);
    tellModel(`The person cancelled the pay link in the Todoku card (${next.service.name}, ${next.recipient}, ${naira(next.amountNaira)}). Nobody can pay it now; nothing is owed.`);
  } catch {
    saving = false;
    editError = "Couldn’t reach Todoku. Try again.";
    render();
  }
}

root.addEventListener("submit", (event) => {
  event.preventDefault();
  void saveEdit(event.target as HTMLFormElement);
});

root.addEventListener("input", (event) => {
  const input = event.target as HTMLInputElement;
  if (input.name === "amount") root.querySelectorAll(".chip").forEach((el) => el.classList.toggle("on", (el as HTMLElement).dataset.amount === digits(input.value)));
});

app.ontoolresult = (result) => {
  const next = asCard(result.structuredContent);
  keepEditKey(result, next);
  if (!next) {
    showError(result.isError ? errorText(result) : "Nothing to show for this one.");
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
  card = null;
  return {};
};

await app.connect();
const context = app.getHostContext();
if (context) app.onhostcontextchanged?.(context);
