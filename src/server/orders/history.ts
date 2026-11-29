import { and, desc, eq, inArray, ne, or, sql } from "drizzle-orm";

import { HISTORY } from "@/config/constants";
import { explorerTxUrl } from "@/config/chain";
import { serviceById } from "@/config/services";
import { activeNetwork } from "@/server/chain/network";
import { db } from "@/server/db/client";
import { orders } from "@/server/db/schema";

import type { OrderStatus } from "./machine";

/**
 * A wallet's own orders (C7): every order it paid for, in every state, newest first. Unpaid quotes (`quoted`,
 * `expired`) are left out: nothing happened to them. Only the signed-in owner reads this.
 */

export const HISTORY_FILTERS = ["all", "active", "delivered", "refunded"] as const;
export type HistoryFilter = (typeof HISTORY_FILTERS)[number];

const VISIBLE: OrderStatus[] = [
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
];

const GROUPS: Record<Exclude<HistoryFilter, "all">, OrderStatus[]> = {
  active: ["awaiting_payment", "held", "delivering", "needs_review", "failed", "reversed"],
  delivered: ["delivered", "released", "delivered_after_refund"],
  refunded: ["refunded", "reclaimed"],
};

export interface HistoryItem {
  id: string;
  status: OrderStatus;
  kind: string;
  service: { id: string; kind: string; name: string; shortName: string; logo: string | null };
  amountLocal: number;
  currency: string;
  recipientLast4: string;
  holderMasked: string | null;
  planName: string | null;
  /** A gift to the Todoku demo line: the receipt names the line, not a person. */
  demoLine: boolean;
  createdAt: string;
}

export interface HistoryPage {
  items: HistoryItem[];
  nextCursor: string | null;
}

type Row = typeof orders.$inferSelect;

function toItem(o: Row): HistoryItem {
  const service = serviceById(o.serviceId);
  return {
    id: o.id,
    status: o.status as OrderStatus,
    kind: o.kind,
    service: {
      id: o.serviceId,
      kind: o.kind,
      name: service?.name ?? o.serviceId,
      shortName: service?.shortName ?? o.serviceId,
      logo: service?.logo ?? null,
    },
    amountLocal: Number(o.amountLocal),
    currency: o.currency,
    recipientLast4: o.recipientLast4,
    holderMasked: o.holderMasked,
    planName: o.variationName,
    demoLine: o.surface === "demo_line",
    createdAt: o.createdAt.toISOString(),
  };
}

/**
 * Cursor = the last row's id. The next page compares against that row's stored (created_at, id) in SQL, so the
 * microseconds JavaScript dates drop can never skip or repeat rows that share a timestamp.
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function whereFor(wallet: string, filter: HistoryFilter, kind?: string) {
  const me = wallet.toLowerCase();
  return and(
    // Your own payments, and drop claims made for you. A drop's claims belong on its own page, not in its
    // funder's history, even though the funder's pot paid for them.
    // A bill paid by sending QIE to its own address belongs to its owner (the refund address), not the inbox.
    or(and(eq(orders.payer, me), ne(orders.surface, "drop")), eq(orders.claimer, me), eq(orders.owner, me)),
    inArray(orders.status, filter === "all" ? VISIBLE : GROUPS[filter]),
    kind ? eq(orders.kind, kind) : undefined,
  );
}

export async function orderHistory(
  wallet: string,
  options: { filter?: HistoryFilter; kind?: string; cursor?: string | null; limit?: number } = {},
): Promise<HistoryPage> {
  const limit = Math.min(options.limit ?? HISTORY.pageSize, HISTORY.pageSize);
  const after = options.cursor && UUID.test(options.cursor) ? options.cursor : null;
  const rows = await db()
    .select()
    .from(orders)
    .where(
      and(
        whereFor(wallet, options.filter ?? "all", options.kind),
        after
          ? sql`(${orders.createdAt}, ${orders.id}) < (select o.created_at, o.id from orders o where o.id = ${after}::uuid)`
          : undefined,
      ),
    )
    .orderBy(desc(orders.createdAt), desc(orders.id))
    .limit(limit + 1);

  const page = rows.slice(0, limit);
  return {
    items: page.map(toItem),
    nextCursor: rows.length > limit ? page[page.length - 1].id : null,
  };
}

// ── CSV export ─────────────────────────────────────────────────────────────────────────────────

export const lagosDateTime = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Africa/Lagos",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

export function csvCell(value: string | number | null | undefined): string {
  const s = value === null || value === undefined ? "" : String(value);
  // Quote every field; double inner quotes. A leading = + - @ is neutralised so spreadsheets never run it.
  const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

export const STATUS_WORDS: Record<string, string> = {
  awaiting_payment: "Confirming payment",
  held: "Delivering",
  delivering: "Delivering",
  delivered: "Delivered",
  released: "Delivered",
  failed: "Refunding",
  refunded: "Refunded",
  reclaimed: "Taken back by you",
  needs_review: "Taking longer",
  reversed: "Refunding",
  delivered_after_refund: "Delivered after refund",
};

/** Every paid order of the wallet as CSV (Lagos time), with explorer links for the payment and settlement. */
export async function orderHistoryCsv(wallet: string, appUrl: string): Promise<string> {
  const rows = await db()
    .select()
    .from(orders)
    .where(whereFor(wallet, "all"))
    .orderBy(desc(orders.createdAt))
    .limit(HISTORY.csvMaxRows);
  const network = activeNetwork();
  const header = [
    "Date (Lagos)",
    "Order",
    "Service",
    "Recipient",
    "Plan",
    "Amount",
    "Currency",
    "Paid with",
    "QUSDC",
    "Status",
    "Payment tx",
    "Settlement tx",
    "Receipt",
  ];
  const lines = rows.map((o) =>
    [
      lagosDateTime.format(o.paidAt ?? o.createdAt),
      o.id,
      serviceById(o.serviceId)?.name ?? o.serviceId,
      o.surface === "demo_line" ? "Todoku demo line" : `•••• ${o.recipientLast4}`,
      o.variationName,
      Number(o.amountLocal).toFixed(2),
      o.currency,
      o.asset,
      (Number(o.amountQusdc) / 1e6).toFixed(6),
      STATUS_WORDS[o.status] ?? o.status,
      o.payTxHash ? explorerTxUrl(network, o.payTxHash) : "",
      o.settledTxHash ? explorerTxUrl(network, o.settledTxHash) : "",
      `${appUrl.replace(/\/$/, "")}/r/${o.receiptSlug}`,
    ]
      .map(csvCell)
      .join(","),
  );
  return [header.map(csvCell).join(","), ...lines].join("\r\n") + "\r\n";
}
