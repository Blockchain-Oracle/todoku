/**
 * Todoku Bridge (bridge.todokupay.xyz, `bridge/` in this repo): any token on any chain into native QIE or QUSDC, no
 * sign-in. `?to=` picks what lands, `?usd=` types a dollar amount; the bridge starts from the holding that covers it.
 */
export const BRIDGE_URL = "https://bridge.todokupay.xyz";

export function bridgeLink({ to = "QIE", usd, recipient }: { to?: "QIE" | "QUSDC"; usd?: number; recipient?: string } = {}): string {
  const params = new URLSearchParams({ to: to.toLowerCase() });
  // Where it lands: this person's Todoku wallet (a passkey wallet isn't the wallet they bridge from).
  if (recipient) params.set("recipient", recipient);
  // Cents, rounded up: the bridge's own fees come out of what you send.
  if (usd !== undefined && Number.isFinite(usd) && usd > 0) params.set("usd", (Math.ceil(usd * 100) / 100).toFixed(2));
  return `${BRIDGE_URL}/app?${params}`;
}

/** What to bridge for a shortfall: the gap plus 10 % for the price moving, never under $1 (the routers' floor). */
export function shortfallUsd(gap: number, usdEach: number | null): number | undefined {
  if (usdEach === null || !(gap > 0)) return undefined;
  return Math.max(1, gap * usdEach * 1.1);
}
