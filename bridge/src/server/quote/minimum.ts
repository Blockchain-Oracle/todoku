/** Relay's minimum is "greater than" at this moment's prices: ask for 5% more, rounded up to 2 significant digits. */
export function roomyMinimum(raw: string): string {
  const n = Number(raw) * 1.05;
  if (!Number.isFinite(n) || n <= 0) return raw;
  const digits = Math.max(0, 1 - Math.floor(Math.log10(n)));
  const f = 10 ** digits;
  return (Math.ceil(n * f) / f).toFixed(digits);
}
