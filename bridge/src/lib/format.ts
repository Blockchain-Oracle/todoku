/** Amounts in the unit people think in: token amounts with a sensible number of digits, USD next to them. */

const usd = new Intl.NumberFormat("en", { style: "currency", currency: "USD", maximumFractionDigits: 2 });
const usdSmall = new Intl.NumberFormat("en", { style: "currency", currency: "USD", maximumSignificantDigits: 2 });

export function formatUsd(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "";
  if (value > 0 && value < 0.01) return usdSmall.format(value);
  return usd.format(value);
}

/** 4 significant digits under 1, 2 decimals up to 10k, none above. */
export function formatAmount(value: number): string {
  if (!Number.isFinite(value) || value === 0) return "0";
  const abs = Math.abs(value);
  if (abs < 0.0001) return "<0.0001";
  if (abs < 1) return value.toLocaleString("en", { maximumSignificantDigits: 4 });
  if (abs < 10_000) return value.toLocaleString("en", { maximumFractionDigits: 2 });
  return value.toLocaleString("en", { maximumFractionDigits: 0 });
}

export function shortAddress(address: string): string {
  return address.length > 12 ? `${address.slice(0, 6)}…${address.slice(-4)}` : address;
}
