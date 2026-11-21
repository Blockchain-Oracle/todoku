import { formatUnits } from "viem";

/** Money formatting. Naira first everywhere (rule: the price people know is the local one). */

const naira = new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN", maximumFractionDigits: 0 });
const nairaKobo = new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN", minimumFractionDigits: 2 });

export function formatNaira(value: number, { kobo = false }: { kobo?: boolean } = {}): string {
  return (kobo ? nairaKobo : naira).format(value);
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
