import { and, desc, eq, inArray, isNotNull, or, sql } from "drizzle-orm";
import { type Address, getAddress } from "viem";

import { AGENT } from "@/config/constants";
import { explorerTxUrl } from "@/config/chain";
import { type ServiceKind, serviceById } from "@/config/services";
import { isValidNgPhone, normalizeNgPhone } from "@/lib/phone";
import { activeNetwork } from "@/server/chain/network";
import { decrypt, encrypt } from "@/server/crypto/pii";
import { db } from "@/server/db/client";
import { agents, orders } from "@/server/db/schema";
import { identityFor, isPaidOnChain, qieNameOwnerStrict } from "@/server/identity/qie-id";
import { STATUS_WORDS, csvCell, lagosDateTime } from "@/server/orders/history";
import { ensureRefCode } from "@/server/rewards/referral";
import type { OrderView } from "@/server/orders/view";
import type { DeliveryVault } from "@/server/providers/vtpass/outcome";

/**
 * Agent and shop mode (C10, D9, D32–D34). A wallet sells to walk-in customers at the agent price when it has a
 * verified QIE ID (the keyless API) or a paid `.qie` name (read on chain). The escrow never needs to know: the
 * agent price is inside the EIP-712 quote the backend signs, so the signed quote is the voucher. Qualification is
 * checked again on every sale (identity is cached ten minutes); an operator can suspend an agent with a reason.
 */

export type AgentRow = typeof agents.$inferSelect;
export type AgentBasis = "verified" | "paid_id";

export const AGENT_KINDS: ServiceKind[] = ["airtime", "data", "electricity", "tv", "exam"];

/** Orders that count as sold: the customer got it. */
const SOLD = ["delivered", "released"] as const;
/** Orders that were paid for (everything but unpaid quotes). */
const PAID_STATES = [
  "awaiting_payment",
  "held",
  "delivering",
  "delivered",
  "released",
  "failed",
  "refunded",
  "reclaimed",
  "needs_review",
  "reversed",
  "delivered_after_refund",
] as const;
const REFUNDED = ["refunded", "reclaimed"] as const;

export class AgentError extends Error {
  constructor(
    readonly code: "not_qualified" | "bad_request" | "handle_taken" | "not_found" | "try_later",
    message: string,
  ) {
    super(message);
    this.name = "AgentError";
  }
}

// ── Qualifying ──────────────────────────────────────────────────────────────────────────────────

export interface Qualification {
  ok: boolean;
  basis: AgentBasis | null;
  qieName: string | null;
  verified: boolean;
  /** Paid on chain: true, false, or null when the chain couldn't be read. */
  paidName: boolean | null;
}

export async function qualify(wallet: Address): Promise<Qualification> {
  const identity = await identityFor(wallet);
  const paidName = identity.qieName ? await isPaidOnChain(identity.qieName) : false;
  const basis: AgentBasis | null = identity.verified ? "verified" : paidName ? "paid_id" : null;
  return { ok: basis !== null, basis, qieName: identity.qieName, verified: identity.verified, paidName };
}

export interface AgentState {
  agent: AgentRow;
  /** Sells at the agent price right now. */
  selling: boolean;
  /** Why not: suspended by an operator, or the QIE ID no longer qualifies. */
  reason: "suspended" | "lapsed" | null;
}

export async function agentRow(wallet: string): Promise<AgentRow | null> {
  const [row] = await db().select().from(agents).where(eq(agents.wallet, wallet.toLowerCase())).limit(1);
  return row ?? null;
}

/** The agent behind a wallet and whether it may sell right now (a sale quote asks this every time). */
export async function agentState(wallet: Address): Promise<AgentState | null> {
  const agent = await agentRow(wallet);
  if (!agent) return null;
  if (agent.status === "suspended") return { agent, selling: false, reason: "suspended" };
  const q = await qualify(wallet);
  if (!q.ok) return { agent, selling: false, reason: "lapsed" };
  if (q.basis !== agent.basis || q.qieName !== agent.qieName) {
    await db()
      .update(agents)
      .set({ basis: q.basis!, qieName: q.qieName, updatedAt: new Date() })
      .where(eq(agents.wallet, agent.wallet));
  }
  return { agent: { ...agent, basis: q.basis!, qieName: q.qieName }, selling: true, reason: null };
}

// ── Applying and editing ────────────────────────────────────────────────────────────────────────

export interface AgentInput {
  shopName?: string;
  area?: string;
  phone?: string;
  handle?: string;
  offers?: string[];
  printWidth?: number;
}

/** Shop links people can't take: Todoku's own words and pages (an agent page must never pass as Todoku). */
const RESERVED_HANDLES = new Set([
  "admin", "api", "app", "help", "official", "ops", "qie", "qie-id", "scorecard", "security", "shop", "staff",
  "support", "team", "todoku", "wallet",
]);

/**
 * Shop names and areas: letters, numbers, spaces and plain punctuation; no phone numbers (they belong in the phone
 * field, printed under the name) and nothing that reads as Todoku itself.
 */
function cleanText(value: string | undefined, max: number, what: string): string {
  const text = (value ?? "").replace(/\s+/g, " ").trim();
  if (text.length < 2) throw new AgentError("bad_request", `Enter the ${what}`);
  if (text.length > max) throw new AgentError("bad_request", `Keep the ${what} under ${max} characters`);
  if (!/^[\p{L}\p{N} &'.,()\/-]+$/u.test(text)) throw new AgentError("bad_request", `Use letters and numbers in the ${what}`);
  if (/\d{6,}/.test(text.replace(/[\s-]/g, ""))) throw new AgentError("bad_request", `Put the phone number in its own field, not in the ${what}`);
  if (/todoku/i.test(text)) throw new AgentError("bad_request", `The ${what} can’t use the Todoku name`);
  return text;
}

function slugify(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 28)
    .replace(/-+$/, "");
}

/** A handle is free when no other agent has it and it isn't someone else's `.qie` name. */
async function assertHandleFree(handle: string, wallet: string, ownLabel: string | null): Promise<void> {
  if (!AGENT.handlePattern.test(handle)) {
    throw new AgentError("bad_request", "Use 3–32 letters, numbers or dashes for the shop link");
  }
  if (RESERVED_HANDLES.has(handle) || handle.includes("todoku")) throw new AgentError("handle_taken", "That link is reserved");
  const [taken] = await db().select({ wallet: agents.wallet }).from(agents).where(eq(agents.handle, handle)).limit(1);
  if (taken && taken.wallet !== wallet) throw new AgentError("handle_taken", "Another shop has that link");
  if (handle !== ownLabel) {
    // Fails closed: if QIE ID can't say who owns the name, the link isn't given out.
    const result = await qieNameOwnerStrict(`${handle}.qie`).catch(() => null);
    if (!result) throw new AgentError("try_later", "Couldn’t check that link with QIE ID. Try again in a minute");
    if (result.owner && result.owner.toLowerCase() !== wallet) {
      throw new AgentError("handle_taken", `${handle}.qie belongs to someone else`);
    }
  }
}

/** The agent's own `.qie` label, else the shop name; then with a piece of the wallet address. Two checks at most. */
async function freeHandle(base: string, wallet: string, ownLabel: string | null): Promise<string> {
  const root = base.length >= 3 ? base : `${base || "shop"}-ng`;
  const candidates = [root, `${root.slice(0, 26)}-${wallet.slice(2, 6)}`];
  for (const candidate of candidates) {
    try {
      await assertHandleFree(candidate, wallet, ownLabel);
      return candidate;
    } catch (error) {
      if (!(error instanceof AgentError) || error.code !== "handle_taken") throw error;
    }
  }
  throw new AgentError("handle_taken", "Choose a link for your shop");
}

/** Two shops racing for one link: the database's unique index decides, and the loser hears it plainly. */
function isUniqueViolation(error: unknown): boolean {
  const e = error as { code?: string; cause?: { code?: string } };
  return e?.code === "23505" || e?.cause?.code === "23505";
}

function cleanOffers(offers: string[] | undefined): string[] {
  const list = (offers ?? AGENT_KINDS).filter((k): k is ServiceKind => (AGENT_KINDS as string[]).includes(k));
  if (list.length === 0) throw new AgentError("bad_request", "Offer at least one service");
  return AGENT_KINDS.filter((k) => list.includes(k));
}

/** Becomes an agent (or updates the details of one). Suspension is never lifted here. */
export async function applyAsAgent(wallet: Address, input: AgentInput): Promise<AgentRow> {
  const address = wallet.toLowerCase();
  const q = await qualify(wallet);
  if (!q.ok || !q.basis) {
    throw new AgentError(
      "not_qualified",
      q.paidName === null
        ? "Couldn’t check your QIE ID on chain. Try again in a minute"
        : "Agents need a verified QIE ID or a paid .qie name",
    );
  }
  const shopName = cleanText(input.shopName, AGENT.shopNameMax, "shop name");
  const area = cleanText(input.area, AGENT.areaMax, "area");
  const phone = normalizeNgPhone(input.phone ?? "");
  if (!isValidNgPhone(phone)) throw new AgentError("bad_request", "Enter the shop’s phone number");

  const ownLabel = q.qieName ? q.qieName.replace(/\.qie$/, "").toLowerCase() : null;
  const existing = await agentRow(address);
  let handle: string;
  if (input.handle) {
    handle = input.handle.trim().toLowerCase().replace(/\.qie$/, "");
    await assertHandleFree(handle, address, ownLabel);
  } else {
    handle = existing?.handle ?? (await freeHandle(ownLabel ?? slugify(shopName), address, ownLabel));
  }
  const values = {
    handle,
    shopName,
    area,
    phoneEnc: encrypt(phone),
    basis: q.basis,
    qieName: q.qieName,
    offers: cleanOffers(input.offers ?? existing?.offers),
    printWidth: input.printWidth && (AGENT.printWidthsMm as readonly number[]).includes(input.printWidth) ? input.printWidth : (existing?.printWidth ?? 58),
    updatedAt: new Date(),
  };
  try {
    const [row] = await db()
      .insert(agents)
      .values({ wallet: address, ...values })
      .onConflictDoUpdate({ target: agents.wallet, set: values })
      .returning();
    return row;
  } catch (error) {
    if (isUniqueViolation(error)) throw new AgentError("handle_taken", "Another shop just took that link");
    throw error;
  }
}

/** Storefront and printer settings: whatever the agent sends, the rest kept. */
export async function updateAgent(wallet: Address, input: AgentInput): Promise<AgentRow> {
  const agent = await agentRow(wallet);
  if (!agent) throw new AgentError("not_found", "Apply first");
  const set: Partial<typeof agents.$inferInsert> = { updatedAt: new Date() };
  if (input.shopName !== undefined) set.shopName = cleanText(input.shopName, AGENT.shopNameMax, "shop name");
  if (input.area !== undefined) set.area = cleanText(input.area, AGENT.areaMax, "area");
  if (input.phone !== undefined) {
    const phone = normalizeNgPhone(input.phone);
    if (!isValidNgPhone(phone)) throw new AgentError("bad_request", "Enter the shop’s phone number");
    set.phoneEnc = encrypt(phone);
  }
  if (input.handle !== undefined && input.handle.trim().toLowerCase() !== agent.handle) {
    const handle = input.handle.trim().toLowerCase().replace(/\.qie$/, "");
    const ownLabel = agent.qieName ? agent.qieName.replace(/\.qie$/, "").toLowerCase() : null;
    await assertHandleFree(handle, agent.wallet, ownLabel);
    set.handle = handle;
  }
  if (input.offers !== undefined) set.offers = cleanOffers(input.offers);
  if (input.printWidth !== undefined) {
    if (!(AGENT.printWidthsMm as readonly number[]).includes(input.printWidth)) {
      throw new AgentError("bad_request", "Pick 58 or 80 mm");
    }
    set.printWidth = input.printWidth;
  }
  try {
    const [row] = await db().update(agents).set(set).where(eq(agents.wallet, agent.wallet)).returning();
    return row;
  } catch (error) {
    if (isUniqueViolation(error)) throw new AgentError("handle_taken", "Another shop just took that link");
    throw error;
  }
}

// ── What the agent sees ─────────────────────────────────────────────────────────────────────────

export interface AgentProfile {
  wallet: string;
  handle: string;
  shopName: string;
  area: string;
  phone: string;
  basis: AgentBasis;
  qieName: string | null;
  status: "active" | "suspended";
  statusReason: string | null;
  offers: string[];
  printWidth: number;
  selling: boolean;
  reason: AgentState["reason"];
}

export function profileOf(state: AgentState): AgentProfile {
  const { agent } = state;
  return {
    wallet: getAddress(agent.wallet),
    handle: agent.handle,
    shopName: agent.shopName,
    area: agent.area,
    phone: decrypt(agent.phoneEnc),
    basis: agent.basis as AgentBasis,
    qieName: agent.qieName,
    status: agent.status as AgentProfile["status"],
    statusReason: agent.statusReason,
    offers: agent.offers,
    printWidth: agent.printWidth,
    selling: state.selling,
    reason: state.reason,
  };
}

export interface SaleItem {
  id: string;
  batchId: string | null;
  status: string;
  service: { id: string; name: string; shortName: string; logo: string | null; kind: string };
  recipientLast4: string;
  planName: string | null;
  customerLabel: string | null;
  amountLocal: number;
  discountLocal: number;
  at: string;
}

function labelOf(enc: string | null): string | null {
  if (!enc) return null;
  try {
    return decrypt(enc);
  } catch {
    return null;
  }
}

export function saleItem(o: typeof orders.$inferSelect): SaleItem {
  const service = serviceById(o.serviceId);
  return {
    id: o.id,
    batchId: o.batchId,
    status: o.status,
    service: {
      id: o.serviceId,
      name: service?.name ?? o.serviceId,
      shortName: service?.shortName ?? o.serviceId,
      logo: service?.logo ?? null,
      kind: o.kind,
    },
    recipientLast4: o.recipientLast4,
    planName: o.variationName,
    customerLabel: labelOf(o.customerLabelEnc),
    amountLocal: Number(o.amountLocal),
    discountLocal: Number(o.discountLocal),
    at: (o.paidAt ?? o.createdAt).toISOString(),
  };
}

export interface DayTotals {
  /** Lagos date, YYYY-MM-DD. */
  day: string;
  sales: number;
  soldLocal: number;
  earnedLocal: number;
}

export interface AgentDashboard {
  profile: AgentProfile;
  today: DayTotals & { inProgress: number; refunded: number };
  days: DayTotals[];
  recent: SaleItem[];
  storefront: { orders: number; earnedLocal: number };
}

const lagosDay = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos", year: "numeric", month: "2-digit", day: "2-digit" });

/** Today and the last days by Lagos date (paid time), recent sales, and what the storefront brought in. */
export async function agentDashboard(state: AgentState): Promise<AgentDashboard> {
  const wallet = state.agent.wallet;
  const sold = sql`${orders.status} in ('delivered', 'released')`;
  const day = sql<string>`to_char(${orders.paidAt} at time zone 'Africa/Lagos', 'YYYY-MM-DD')`;
  const since = sql`${orders.paidAt} > now() - make_interval(days => ${AGENT.summaryDays + 1})`;

  const [perDay, todayExtra, recentRows, shopRows] = await Promise.all([
    db()
      .select({
        day,
        sales: sql<number>`count(*) filter (where ${sold})::int`,
        soldLocal: sql<string>`coalesce(sum(${orders.amountLocal}) filter (where ${sold}), 0)`,
        earnedLocal: sql<string>`coalesce(sum(${orders.discountLocal}) filter (where ${sold}), 0)`,
      })
      .from(orders)
      .where(and(eq(orders.agentId, wallet), isNotNull(orders.paidAt), since))
      .groupBy(day),
    db()
      .select({
        inProgress: sql<number>`count(*) filter (where ${orders.status} in ('awaiting_payment', 'held', 'delivering', 'needs_review', 'failed', 'reversed'))::int`,
        refunded: sql<number>`count(*) filter (where ${inArray(orders.status, [...REFUNDED])})::int`,
      })
      .from(orders)
      .where(
        and(
          eq(orders.agentId, wallet),
          sql`(${orders.paidAt} at time zone 'Africa/Lagos')::date = (now() at time zone 'Africa/Lagos')::date`,
        ),
      ),
    db()
      .select()
      .from(orders)
      .where(and(eq(orders.agentId, wallet), inArray(orders.status, [...PAID_STATES])))
      .orderBy(desc(orders.createdAt))
      .limit(AGENT.recentSales),
    db()
      .select({
        orders: sql<number>`count(*) filter (where ${inArray(orders.status, [...SOLD])})::int`,
        earnedLocal: sql<string>`coalesce((select sum(r.amount_local) from rewards r where r.wallet = ${wallet} and r.kind like 'shop%' and r.status in ('pending', 'sending', 'sent')), 0)`,
      })
      .from(orders)
      .where(eq(orders.viaShop, wallet)),
  ]);

  const byDay = new Map(perDay.map((d) => [d.day, d]));
  const days: DayTotals[] = [];
  for (let i = AGENT.summaryDays - 1; i >= 0; i--) {
    const key = lagosDay.format(new Date(Date.now() - i * 86_400_000));
    const row = byDay.get(key);
    days.push({
      day: key,
      sales: row?.sales ?? 0,
      soldLocal: Number(row?.soldLocal ?? 0),
      earnedLocal: Number(row?.earnedLocal ?? 0),
    });
  }
  const today = days[days.length - 1];
  return {
    profile: profileOf(state),
    today: { ...today, inProgress: todayExtra[0]?.inProgress ?? 0, refunded: todayExtra[0]?.refunded ?? 0 },
    days,
    recent: recentRows.map(saleItem),
    storefront: { orders: shopRows[0]?.orders ?? 0, earnedLocal: Number(shopRows[0]?.earnedLocal ?? 0) },
  };
}

/** One bulk sale: every line with its own status. Only the agent who paid reads it. */
export async function batchSales(wallet: string, batchId: string): Promise<SaleItem[] | null> {
  const rows = await db()
    .select()
    .from(orders)
    .where(and(eq(orders.batchId, batchId), eq(orders.payer, wallet.toLowerCase())))
    .orderBy(orders.createdAt, orders.id);
  return rows.length ? rows.map(saleItem) : null;
}

/** The agent's sales as CSV, Lagos time: face value, what the agent paid, and what they kept. */
export async function agentSalesCsv(wallet: string, appUrl: string, from?: string, to?: string): Promise<string> {
  const range = [
    from ? sql`(${orders.paidAt} at time zone 'Africa/Lagos')::date >= ${from}::date` : undefined,
    to ? sql`(${orders.paidAt} at time zone 'Africa/Lagos')::date <= ${to}::date` : undefined,
  ].filter(Boolean);
  const rows = await db()
    .select()
    .from(orders)
    .where(and(eq(orders.agentId, wallet.toLowerCase()), inArray(orders.status, [...PAID_STATES]), ...range))
    .orderBy(desc(orders.paidAt))
    .limit(5_000);
  const network = activeNetwork();
  const header = [
    "Date (Lagos)",
    "Order",
    "Customer",
    "Service",
    "Recipient",
    "Plan",
    "Face value",
    "You paid (net)",
    "You kept",
    "Currency",
    "Status",
    "Bulk sale",
    "Payment tx",
    "Receipt",
  ];
  const lines = rows.map((o) => {
    const face = Number(o.amountLocal);
    const kept = Number(o.discountLocal);
    const sold = (SOLD as readonly string[]).includes(o.status);
    return [
      lagosDateTime.format(o.paidAt ?? o.createdAt),
      o.id,
      labelOf(o.customerLabelEnc),
      serviceById(o.serviceId)?.name ?? o.serviceId,
      o.recipientLast4 ? `•••• ${o.recipientLast4}` : "",
      o.variationName,
      face.toFixed(2),
      // What left the wallet and stayed out: a refunded line came back in full.
      (REFUNDED as readonly string[]).includes(o.status) ? "0.00" : (face - kept).toFixed(2),
      sold ? kept.toFixed(2) : "0.00",
      o.currency,
      STATUS_WORDS[o.status] ?? o.status,
      o.batchId ?? "",
      o.payTxHash ? explorerTxUrl(network, o.payTxHash) : "",
      `${appUrl.replace(/\/$/, "")}/r/${o.receiptSlug}`,
    ]
      .map(csvCell)
      .join(",");
  });
  return [header.map(csvCell).join(","), ...lines].join("\r\n") + "\r\n";
}

/** What a shop receipt prints (C6, C10, D13): the order, the private customer note, and the token once delivered. */
export interface ShopReceipt {
  view: OrderView;
  /** What the agent kept under the face value (private to the agent). */
  discountLocal: number;
  /** The bulk sale this line belongs to. */
  batchId: string | null;
  /** The full number, meter or card: the agent typed it, and the walk-in customer needs it on paper. */
  recipient: string | null;
  customerLabel: string | null;
  vault: DeliveryVault | null;
}

export interface ShopReceipts {
  shop: { shopName: string; area: string; phone: string; handle: string; printWidth: number } | null;
  receipts: ShopReceipt[];
}

// ── Storefront (public) ─────────────────────────────────────────────────────────────────────────

export interface Storefront {
  handle: string;
  shopName: string;
  area: string;
  qieName: string | null;
  basis: AgentBasis;
  open: boolean;
  offers: string[];
  stats: { delivered: number; successRate: number | null; medianSeconds: number | null };
  since: string;
  /** The shop's invite: a brand-new wallet that arrives through the storefront counts as its referral. */
  invite: string;
}

export async function storefront(rawHandle: string): Promise<Storefront | null> {
  const handle = rawHandle.toLowerCase().replace(/\.qie$/, "");
  if (!AGENT.handlePattern.test(handle)) return null;
  const [agent] = await db().select().from(agents).where(eq(agents.handle, handle)).limit(1);
  if (!agent) return null;
  const mine = or(eq(orders.agentId, agent.wallet), eq(orders.viaShop, agent.wallet));
  const [stats] = await db()
    .select({
      delivered: sql<number>`count(*) filter (where ${inArray(orders.status, [...SOLD])})::int`,
      refunded: sql<number>`count(*) filter (where ${inArray(orders.status, [...REFUNDED])})::int`,
      medianSeconds: sql<
        number | null
      >`percentile_cont(0.5) within group (order by extract(epoch from ${orders.deliveredAt} - ${orders.paidAt})) filter (where ${orders.deliveredAt} is not null and ${orders.paidAt} is not null)`,
    })
    .from(orders)
    .where(and(mine, sql`${orders.paidAt} > now() - interval '90 days'`));
  const delivered = stats?.delivered ?? 0;
  const finished = delivered + (stats?.refunded ?? 0);
  // Open only while the shop still qualifies: a lapsed QIE ID closes the page and its badge with it.
  const state = await agentState(getAddress(agent.wallet));
  return {
    handle: agent.handle,
    shopName: agent.shopName,
    area: agent.area,
    qieName: state?.agent.qieName ?? agent.qieName,
    basis: (state?.agent.basis ?? agent.basis) as AgentBasis,
    open: Boolean(state?.selling),
    offers: agent.offers,
    stats: {
      delivered,
      successRate: finished > 0 ? delivered / finished : null,
      medianSeconds: stats?.medianSeconds !== null && stats?.medianSeconds !== undefined ? Number(stats.medianSeconds) : null,
    },
    since: agent.createdAt.toISOString(),
    // The shop's own invite code, never its `.qie` name: a name can change hands, a code can't.
    invite: await ensureRefCode(getAddress(agent.wallet)),
  };
}

/** The shop a storefront link names, if it is open and isn't the payer (C10 attribution). */
export async function resolveShop(rawHandle: string, payer: string): Promise<{ wallet: string; shopName: string } | null> {
  const handle = rawHandle.toLowerCase().replace(/\.qie$/, "");
  if (!AGENT.handlePattern.test(handle)) return null;
  const [agent] = await db()
    .select({ wallet: agents.wallet, shopName: agents.shopName, status: agents.status })
    .from(agents)
    .where(eq(agents.handle, handle))
    .limit(1);
  if (!agent || agent.status !== "active" || agent.wallet === payer.toLowerCase()) return null;
  if (!(await shopIsOpen(agent.wallet))) return null;
  return { wallet: agent.wallet, shopName: agent.shopName };
}

/** A shop earns from its link only while it is active and its QIE ID still qualifies. */
export async function shopIsOpen(wallet: string): Promise<boolean> {
  const state = await agentState(getAddress(wallet)).catch(() => null);
  return Boolean(state?.selling);
}

/** Wallets of suspended agents: they earn nothing from links (shop share or invites) while suspended. */
export async function isSuspendedAgent(wallet: string): Promise<boolean> {
  const row = await agentRow(wallet);
  return row?.status === "suspended";
}

// ── Operator ────────────────────────────────────────────────────────────────────────────────────

export async function listAgents() {
  const rows = await db()
    .select({
      wallet: agents.wallet,
      handle: agents.handle,
      shopName: agents.shopName,
      area: agents.area,
      basis: agents.basis,
      qieName: agents.qieName,
      status: agents.status,
      statusReason: agents.statusReason,
      createdAt: agents.createdAt,
      sales: sql<number>`(select count(*)::int from ${orders} o where o.agent_id = ${agents.wallet} and o.status in ('delivered', 'released'))`,
    })
    .from(agents)
    .orderBy(desc(agents.createdAt))
    .limit(200);
  return rows.map((r) => ({ ...r, wallet: getAddress(r.wallet), createdAt: r.createdAt.toISOString() }));
}

export async function setAgentStatus(wallet: string, status: "active" | "suspended", reason: string | null): Promise<boolean> {
  const updated = await db()
    .update(agents)
    .set({ status, statusReason: status === "suspended" ? (reason ?? "Suspended by Todoku") : null, updatedAt: new Date() })
    .where(eq(agents.wallet, wallet.toLowerCase()))
    .returning({ wallet: agents.wallet });
  return updated.length > 0;
}

/** Every active shop, newest first, for the public directory (`/shops`): name, area and storefront handle only. */
export async function shopDirectory(): Promise<{ handle: string; shopName: string; area: string; since: string }[]> {
  const rows = await db()
    .select({ handle: agents.handle, shopName: agents.shopName, area: agents.area, createdAt: agents.createdAt })
    .from(agents)
    .where(eq(agents.status, "active"))
    .orderBy(desc(agents.createdAt))
    .limit(200);
  return rows.map((r) => ({ handle: r.handle, shopName: r.shopName, area: r.area, since: r.createdAt.toISOString() }));
}
