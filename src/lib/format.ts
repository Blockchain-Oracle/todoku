import { formatUnits } from "viem";

/** Money formatting. Naira first everywhere (rule: the price people know is the local one). */

const naira = new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN", maximumFractionDigits: 0 });
const nairaKobo = new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN", minimumFractionDigits: 2 });

export function formatNaira(value: number, { kobo = false }: { kobo?: boolean } = {}): string {
  return (kobo ? nairaKobo : naira).format(value);
}

/** Each currency shown the way its own country writes it (Ksh 100, GH₵20). */
const LOCALES: Record<string, string> = { NGN: "en-NG", KES: "en-KE", GHS: "en-GH", ZAR: "en-ZA" };
const localFormats = new Map<string, Intl.NumberFormat>();

/**
 * An order's money in its own currency: naira for Nigerian bills, shillings or cedis for airtime abroad (S14).
 * Naira is the default, so Nigerian screens read exactly as before.
 */
export function formatLocal(value: number, currency = "NGN", { kobo = false }: { kobo?: boolean } = {}): string {
  if (currency === "NGN") return formatNaira(value, { kobo });
  const key = `${currency}:${kobo}`;
  let format = localFormats.get(key);
  if (!format) {
    format = new Intl.NumberFormat(LOCALES[currency] ?? "en", {
      style: "currency",
      currency,
      minimumFractionDigits: kobo ? 2 : 0,
      maximumFractionDigits: kobo ? 2 : 0,
    });
    localFormats.set(key, format);
  }
  return format.format(value);
}

/** Token amount with sensible precision: more digits for small balances, fewer for large ones. */
export function formatToken(value: bigint, decimals: number, maxFraction?: number): string {
  const n = Number(formatUnits(value, decimals));
  const digits = maxFraction ?? (n === 0 ? 0 : n < 1 ? 4 : n < 1_000 ? 2 : 0);
  return new Intl.NumberFormat("en-US", { maximumFractionDigits: digits }).format(n);
}

export function shortAddress(address: string): string {
  return `${address.slice(0, 6)}…${address.slice(-4)}`;
}

/** "8 s", "2.5 min", "1.4 h", "2 days": how long something took, at a precision people read at a glance. */
export function formatDuration(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) return "–";
  if (seconds < 60) return `${Math.max(1, Math.round(seconds))}\u00a0s`;
  const minutes = seconds / 60;
  if (minutes < 60) return `${minutes < 10 ? Math.round(minutes * 10) / 10 : Math.round(minutes)}\u00a0min`;
  const hours = minutes / 60;
  if (hours < 48) return `${Math.round(hours * 10) / 10}\u00a0h`;
  return `${Math.round(hours / 24)} days`;
}

/** "97%" or "99.4%" (one decimal only when it matters). */
export function formatPercent(share: number | null | undefined): string {
  if (share === null || share === undefined || !Number.isFinite(share)) return "–";
  const pct = share * 100;
  // Near 100% the decimal is the story (99.4% is not 99%); elsewhere whole numbers read cleaner.
  const precise = pct >= 99 && pct < 100;
  return `${precise ? Math.floor(pct * 10) / 10 : Math.round(pct)}%`;
}
