import type { TimelineStep } from "@/lib/order-copy";

/**
 * The bill card: what the agent tools return for one bill and what the in-chat card (an MCP App, `src/mcp/cards/bill`) draws.
 * The server decides the stage and the words; the card only draws them, so every host shows the same thing.
 */

export type BillCardStage =
  /** A pay link nobody has paid yet. */
  | "pay"
  /** A wallet quote waiting for that wallet to sign. */
  | "wallet"
  | "delivering"
  /** Paid, and the provider is slow to answer. */
  | "review"
  | "delivered"
  | "refunding"
  | "refunded"
  | "expired"
  /** The asker cancelled the pay link before anyone paid. */
  | "cancelled";

export interface BillCard {
  kind: "bill_card";
  stage: BillCardStage;
  /** The stage in plain words, e.g. "Waiting for payment". */
  status: string;
  /** A line under the status, e.g. "Paid by abu.qie". */
  detail: string | null;
  service: {
    id: string;
    name: string;
    kind: string;
    logoUrl: string | null;
    /** What the number is: phone, meter, smartcard, jamb_profile or none. */
    recipientKind: string;
    choosesPlan: boolean;
    minNaira: number | null;
  };
  /** e.g. "Phone •••• 1111". */
  recipient: string;
  holder: string | null;
  plan: string | null;
  /** The amount in the bill's own currency (the name is from when every bill was in naira). */
  amountNaira: number;
  /** NGN for Nigerian bills; KES or GHS for airtime abroad. */
  currency: string;
  note: string | null;
  payUrl: string | null;
  payLinkId: string | null;
  orderId: string | null;
  expiresAt: string | null;
  receiptUrl: string | null;
  finished: boolean;
  /** Bills go through VTpass's test system (Test bills) while live access is closed; the QIE and escrow are real. */
  testMode?: boolean;
  /** The app's own two lines for this bill (the pay-link page's): who it's for, and what it buys. */
  title?: string;
  subtitle?: string;
  /** The biller's logo file in /logos (the app's OperatorLogo). */
  logo?: string | null;
  /** An order's timeline, exactly as the app's order page draws it. */
  timeline?: TimelineStep[];
}

/**
 * Where the card's Edit key travels: in the tool result's `_meta` (for the card, not the model), only from quote and
 * update_bill. order_status never sends it, so someone who only has the link can't change it.
 */
export const EDIT_KEY_META = "todoku/editKey";

export const FINISHED_STAGES: ReadonlySet<BillCardStage> = new Set(["delivered", "refunded", "expired", "cancelled"]);

/** An order's status as a card stage (`wallet` is for a quote not paid yet). */
export function stageForOrder(status: string): BillCardStage {
  switch (status) {
    case "quoted":
    case "awaiting_payment":
      return "wallet";
    case "held":
    case "delivering":
      return "delivering";
    case "needs_review":
      return "review";
    case "delivered":
    case "released":
    case "delivered_after_refund":
      return "delivered";
    case "failed":
    case "reversed":
      return "refunding";
    case "refunded":
    case "reclaimed":
      return "refunded";
    default:
      return "expired";
  }
}

/** What the recipient is called for a service's kind of number. */
export function recipientLabel(kind: string, last4: string): string {
  if (!last4) return "No number needed";
  const noun = kind === "meter" ? "Meter" : kind === "smartcard" ? "Card" : kind === "jamb_profile" ? "Profile" : "Phone";
  return `${noun} •••• ${last4}`;
}

export function formatNaira(amount: number): string {
  return `₦${amount.toLocaleString("en-NG", { maximumFractionDigits: 2 })}`;
}

const SYMBOLS: Record<string, string> = { NGN: "₦", KES: "Ksh ", GHS: "GH₵", ZAR: "R " };

/** A card's amount in its own currency: ₦500, Ksh 100, GH₵20. */
export function formatCardMoney(amount: number, currency = "NGN"): string {
  return `${SYMBOLS[currency] ?? `${currency} `}${amount.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
}
