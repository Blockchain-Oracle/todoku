import { formatEther } from "viem";

/** Number rules (Hashi's): a minimum never rounds down, a maximum never rounds up. */

/** A short "about" figure for a fee: two significant digits, rounded up (a minimum never rounds down). */
export function feeText(wei: bigint): string {
  const value = Number(formatEther(wei));
  if (value <= 0) return "0";
  const scale = 10 ** (Math.floor(Math.log10(value)) - 1);
  return String(Number((Math.ceil(value / scale) * scale).toPrecision(2)));
}

/** A most-you-can-send figure: four significant digits, rounded down (a maximum never rounds up). */
export function maxText(wei: bigint): string | null {
  const value = Number(formatEther(wei));
  if (value <= 0) return null;
  const scale = 10 ** (Math.floor(Math.log10(value)) - 3);
  const down = Math.floor(value / scale) * scale;
  const text = String(Number(down.toPrecision(4)));
  return Number(text) > 0 ? text : null;
}
