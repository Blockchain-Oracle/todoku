import { BILLS } from "@/config/constants";
import type { ServiceEntry } from "@/config/services";

/**
 * Meters, smartcards and JAMB profiles: how long the number is, and when it is complete enough to check.
 * Shared by the pay screens (when to verify) and the server (what to accept).
 */

export type MeterType = "prepaid" | "postpaid";

export function recipientDigits(service: Pick<ServiceEntry, "recipient">): { min: number; max: number } | null {
  switch (service.recipient) {
    case "meter":
      return BILLS.meterDigits;
    case "smartcard":
      return BILLS.smartcardDigits;
    case "jamb_profile":
      return { min: BILLS.jambProfileDigits, max: BILLS.jambProfileDigits };
    default:
      return null;
  }
}

export function onlyDigits(value: string, max = 16): string {
  return value.replace(/\D/g, "").slice(0, max);
}

/**
 * True when the number has a length the provider could know. Prepaid meters have 11 or 13 digits exactly, so a
 * 13-digit meter is never checked at 11 (which could be someone else's meter).
 */
export function isCompleteRecipient(
  service: Pick<ServiceEntry, "recipient">,
  digits: string,
  meterType?: MeterType,
): boolean {
  if (service.recipient === "meter" && meterType === "prepaid") {
    return (BILLS.prepaidMeterLengths as readonly number[]).includes(digits.length);
  }
  const range = recipientDigits(service);
  return range !== null && digits.length >= range.min && digits.length <= range.max;
}

/** "26362054405982757802" → "2636 2054 4059 8275 7802": how meters and receipts print tokens. */
export function groupDigits(value: string, size = 4): string {
  const compact = value.replace(/\s+/g, "");
  if (!/^\d+$/.test(compact)) return value;
  return compact.match(new RegExp(`.{1,${size}}`, "g"))!.join(" ");
}

/** "2025-02-06" → "6 Feb 2025". */
export function formatDay(isoDay: string): string {
  const [y, m, d] = isoDay.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-NG", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

/** What the verify card and pay screens get back from /api/verify. */
export interface VerifyResult {
  ok: boolean;
  holderName: string | null;
  address: string | null;
  minimumAmount: number | null;
  arrears: number | null;
  outstanding: number | null;
  canVend: boolean | null;
  status: string | null;
  dueDate: string | null;
  currentBouquet: string | null;
  currentBouquetCode: string | null;
  renewalAmount: number | null;
  balance: number | null;
  problem: "not_found" | "cannot_vend" | "provider_unavailable" | "rate_limited" | "not_open" | null;
  /** Signed out: the name is masked and the address left out. */
  masked?: boolean;
}
