import { ChevronRight } from "lucide-react";
import Link from "next/link";

import { formatLocal } from "@/lib/format";
import { orderTitle, planLabel, statusLabel, type Tone } from "@/lib/order-copy";
import { cn } from "@/lib/utils";
import type { HistoryItem } from "@/server/orders/history";

import { OperatorLogo } from "../pay/operator-logo";

/**
 * One order in a list (Dime's date-grouped history, Refero 351a6af5): logo, what and to whom, the time, and the
 * amount on the right with its status. Refunded money reads as returned, not spent.
 */

export const PILL: Record<Tone, string> = {
  neutral: "bg-muted text-foreground",
  progress: "bg-muted text-foreground",
  success: "bg-success text-success-foreground",
  refund: "bg-refund-surface text-refund",
  warning: "bg-warning text-warning-foreground",
  muted: "bg-muted text-muted-foreground",
};

export function StatusPill({ status, className }: { status: HistoryItem["status"]; className?: string }) {
  const { label, tone } = statusLabel(status);
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold", PILL[tone], className)}>
      {tone === "progress" ? <span className="size-1.5 animate-pulse rounded-full bg-current" /> : null}
      {label}
    </span>
  );
}

const RETURNED = new Set(["refunded", "reclaimed"]);
const time = new Intl.DateTimeFormat("en-NG", { hour: "numeric", minute: "2-digit", timeZone: "Africa/Lagos" });
const dateTime = new Intl.DateTimeFormat("en-NG", {
  day: "numeric",
  month: "short",
  hour: "numeric",
  minute: "2-digit",
  timeZone: "Africa/Lagos",
});

/** `when="time"` under a day heading; `when="date"` where rows stand alone (Home). */
export function OrderRow({ item, when = "time" }: { item: HistoryItem; when?: "time" | "date" }) {
  const returned = RETURNED.has(item.status);
  const to = item.demoLine ? "Todoku demo line" : `To •••• ${item.recipientLast4}`;
  return (
    <Link
      href={`/app/orders/${item.id}`}
      className="group flex items-center gap-3 rounded-2xl px-2 py-2.5 transition-colors hover:bg-muted"
    >
      <OperatorLogo name={item.service.shortName} logo={item.service.logo} className="size-11" />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-semibold">
          {orderTitle(item)}
          {item.planName ? <span className="font-normal text-muted-foreground"> · {planLabel(item.planName)}</span> : null}
        </span>
        <span className="block truncate text-sm text-muted-foreground">
          {to} · {(when === "time" ? time : dateTime).format(new Date(item.createdAt))}
        </span>
      </span>
      <span className="flex flex-col items-end gap-1">
        <span className={cn("amount font-semibold", returned && "text-muted-foreground line-through decoration-1")}>
          {formatLocal(item.amountLocal, item.currency)}
        </span>
        <StatusPill status={item.status} />
      </span>
      <ChevronRight className="hidden size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5 md:block" />
    </Link>
  );
}

const dayKey = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos" });
const dayLabel = new Intl.DateTimeFormat("en-NG", { weekday: "short", day: "numeric", month: "short", timeZone: "Africa/Lagos" });

/** Groups orders by Lagos calendar day: "Today", "Yesterday", "Tue, 18 Nov". */
export function groupByDay(items: HistoryItem[], now: number): { key: string; label: string; spent: number; items: HistoryItem[] }[] {
  const today = dayKey.format(new Date(now));
  const yesterday = dayKey.format(new Date(now - 24 * 60 * 60 * 1000));
  const groups = new Map<string, { key: string; label: string; spent: number; items: HistoryItem[] }>();
  for (const item of items) {
    const date = new Date(item.createdAt);
    const key = dayKey.format(date);
    let group = groups.get(key);
    if (!group) {
      const label = key === today ? "Today" : key === yesterday ? "Yesterday" : dayLabel.format(date);
      group = { key, label, spent: 0, items: [] };
      groups.set(key, group);
    }
    group.items.push(item);
    if (!RETURNED.has(item.status)) group.spent += item.amountLocal;
  }
  return [...groups.values()];
}
