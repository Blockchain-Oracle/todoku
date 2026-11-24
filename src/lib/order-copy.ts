import { qusdcSymbol } from "@/lib/network";
import { bouquetLabel, describePlan, validityLabel } from "@/lib/plans";
import type { OrderView } from "@/server/orders/view";

/**
 * Every order state and failure in plain words (rule 12: no raw codes on screen). Shared by the order page, the
 * public receipt and its share image, so all three always say the same thing.
 */

/** `refund`: the money went back to the payer, a good ending that isn't a delivery (blue, not green). */
export type Tone = "neutral" | "progress" | "success" | "refund" | "warning" | "muted";

export function statusLabel(status: OrderView["status"]): { label: string; tone: Tone } {
  switch (status) {
    case "quoted":
    case "awaiting_payment":
      return { label: "Confirming payment", tone: "progress" };
    case "held":
    case "delivering":
      return { label: "Delivering", tone: "progress" };
    case "delivered":
    case "released":
      return { label: "Delivered", tone: "success" };
    case "failed":
    case "reversed":
      return { label: "Refunding", tone: "warning" };
    case "refunded":
      return { label: "Refunded", tone: "refund" };
    case "reclaimed":
      return { label: "Money taken back", tone: "refund" };
    case "needs_review":
      return { label: "Taking longer", tone: "warning" };
    case "expired":
      return { label: "Not paid", tone: "muted" };
    case "delivered_after_refund":
      return { label: "Delivered", tone: "success" };
  }
}

/** What was being bought, in a word for failure lines: a top-up, a payment, a subscription, PINs. */
const NOUN: Record<string, { thing: string; to: string }> = {
  airtime: { thing: "top-up", to: "number" },
  data: { thing: "top-up", to: "number" },
  electricity: { thing: "payment", to: "meter" },
  tv: { thing: "subscription", to: "card" },
  exam: { thing: "PIN purchase", to: "profile" },
};

/** Why an order wasn't delivered, naming the operator or biller. */
export function failureCopy(reason: string | null, provider: string, kind = "airtime"): string {
  const { thing, to } = NOUN[kind] ?? NOUN.airtime;
  switch (reason) {
    case "provider_not_configured":
    case "provider_paused":
    case "provider_not_available":
    case "float_empty":
    case "biller_down":
      return `${provider} isn’t taking orders right now, so nothing was sent.`;
    case "provider_failed":
    case "not_processed":
      return `${provider} said the ${thing} failed.`;
    case "reversed":
      return `${provider} reversed the ${thing}.`;
    case "no_record":
      return `${provider} has no record of the ${thing}.`;
    case "invalid_request":
    case "below_minimum":
    case "above_maximum":
      return `${provider} didn’t accept this amount for this ${to}.`;
    case "account_problem":
      return `${provider} couldn’t serve this ${to} right now.`;
    case "duplicate":
      return `${provider} treated it as a repeat of an earlier order.`;
    case "already_paid":
      return "Someone else paid this link first, so nothing was bought.";
    default:
      return "It couldn’t be delivered.";
  }
}

/**
 * Who it went to, never in full: "•••• 4567", "the Todoku demo line" for a gift (C22), or null for WAEC PINs,
 * which go to no one but the buyer.
 */
export function recipientLabel(view: Pick<OrderView, "demoLine" | "recipientLast4">): string | null {
  if (view.demoLine) return "the Todoku demo line";
  return view.recipientLast4 ? `•••• ${view.recipientLast4}` : null;
}

/** "MTN airtime", "Airtel data", "Ikeja Electric", "DStv", "3 WAEC PINs". */
export function orderTitle(view: Pick<OrderView, "service"> & { quantity?: number | null }): string {
  if (view.service.kind === "airtime") return `${view.service.name} airtime`;
  if (view.service.kind === "data") return `${view.service.name} data`;
  if (view.service.kind === "exam" && (view.quantity ?? 1) > 1) {
    return `${view.quantity} ${view.service.name.split(" ")[0]} PINs`;
  }
  return view.service.name;
}

/** "MTN airtime to •••• 4567", "3 WAEC PINs". */
export function orderLine(view: Pick<OrderView, "service" | "demoLine" | "recipientLast4"> & { quantity?: number | null }): string {
  const to = recipientLabel(view);
  return to ? `${orderTitle(view)} to ${to}` : orderTitle(view);
}

/** The plan line under a title: a data plan's size and validity, a bouquet's name, a meter's type. */
export function orderDetail(view: Pick<OrderView, "service" | "planName" | "meterType">): string | null {
  if (view.service.kind === "electricity") return view.meterType === "postpaid" ? "Postpaid" : "Prepaid";
  if (!view.planName) return null;
  if (view.service.kind === "tv") return bouquetLabel(view.planName);
  if (view.service.kind === "exam") return view.planName;
  return planLabel(view.planName);
}

export interface TimelineStep {
  title: string;
  description?: string;
  at?: string | null;
  href?: string | null;
  hrefLabel?: string;
  state: "done" | "active" | "failed" | "todo";
  /** The step that is good news (delivered, refunded) gets the "done" colour. */
  good?: boolean;
  /** Money went back to the payer: the good-news step is blue, not green. */
  refund?: boolean;
}

const DELIVERED = new Set(["delivered", "released", "delivered_after_refund"]);

/** How the money left the escrow, for orders that reached a settlement: what the settle transaction did. */
export function settlement(view: Pick<OrderView, "status" | "events">): "release" | "refund" | "reclaim" | null {
  switch (view.status) {
    case "released":
    case "reversed":
      return "release";
    case "refunded":
      return "refund";
    case "reclaimed":
      return "reclaim";
    case "delivered_after_refund":
      return view.events.some((e) => e.status === "reclaimed") ? "reclaim" : "refund";
    default:
      return null;
  }
}

export const SETTLEMENT_LABEL = { release: "Release", refund: "Refund", reclaim: "Reclaim" } as const;
const FAILED = new Set(["failed", "refunded", "reversed"]);

/**
 * Paid → delivering → delivered or refunded, each with its time and transaction (Wise's status timeline,
 * Refero d0366724). The money always ends somewhere visible: released to Todoku, or back with the payer.
 */
export function orderTimeline(view: OrderView): TimelineStep[] {
  const s = view.status;
  const provider = view.service.name;
  const eventAt = (status: string) => view.events.findLast((e) => e.status === status)?.at ?? null;

  if (s === "expired" && !view.paidAt) {
    return [
      { title: "Price expired", description: "Nothing was paid, so nothing was taken.", state: "failed", at: eventAt("expired") },
    ];
  }

  const paid: TimelineStep = view.paidAt
    ? { title: "Paid", description: "Held safely on QIE until it’s delivered.", at: view.paidAt, href: view.tx.pay, hrefLabel: "Payment", state: "done" }
    : { title: "Confirming your payment", description: "Waiting for the QIE network to confirm.", state: "active", href: view.tx.pay, hrefLabel: "Payment" };

  let deliver: TimelineStep;
  if (DELIVERED.has(s)) {
    deliver = { title: `Delivered by ${provider}`, at: view.deliveredAt, state: "done", good: true };
  } else if (FAILED.has(s) || s === "reclaimed") {
    deliver = {
      title: s === "reclaimed" ? "Not delivered" : `${provider} couldn’t deliver`,
      description: s === "reclaimed" ? undefined : failureCopy(view.failureReason, provider, view.service.kind),
      at: eventAt("failed"),
      state: "failed",
    };
  } else if (s === "needs_review") {
    deliver = {
      title: "Taking longer than usual",
      description: `${provider} hasn’t confirmed yet. We keep checking; if it doesn’t arrive, you get your money back.`,
      state: "active",
    };
  } else {
    deliver = { title: `Sending to ${provider}`, description: view.paidAt ? "Usually takes a few seconds." : undefined, state: view.paidAt ? "active" : "todo" };
  }

  let settle: TimelineStep;
  if (s === "delivered_after_refund") {
    const how = settlement(view);
    settle = {
      title: how === "reclaim" ? "You took your money back" : "Refunded to your wallet",
      description: "It arrived after the refund. Both are yours to keep.",
      at: view.settledAt,
      href: view.tx.settle,
      hrefLabel: how === "reclaim" ? "Reclaim" : "Refund",
      state: "done",
      good: true,
      refund: true,
    };
  } else if (s === "released") {
    settle = { title: "Done", description: "The payment was released on QIE.", at: view.settledAt, href: view.tx.settle, hrefLabel: "Release", state: "done" };
  } else if (s === "delivered") {
    settle = { title: "Releasing the payment", state: "active" };
  } else if (s === "refunded") {
    settle = { title: "Refunded to your wallet", description: `Back in ${qusdcSymbol}, automatically.`, at: view.settledAt, href: view.tx.settle, hrefLabel: "Refund", state: "done", good: true, refund: true };
  } else if (s === "reclaimed") {
    settle = { title: "You took your money back", at: view.settledAt, href: view.tx.settle, hrefLabel: "Reclaim", state: "done", good: true, refund: true };
  } else if (s === "failed" || s === "reversed") {
    settle = { title: "Refunding to your wallet", description: "Automatic. No need to do anything.", state: "active" };
  } else {
    settle = { title: "Delivered or refunded", state: "todo" };
  }

  return [paid, deliver, settle];
}

/** "75MB · 1 day" from the provider's long plan name, or the name itself when it has neither. */
export function planLabel(name: string): string {
  const plan = describePlan({ code: "", name, amount: 0 });
  const parts = [plan.size, validityLabel(plan.validityDays)].filter(Boolean);
  return parts.length ? parts.join(" · ") : name;
}
