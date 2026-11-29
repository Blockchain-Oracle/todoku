import "server-only";

import { BSC_LANE } from "@/engine/lanes";

/**
 * QIE's BNB Chain lane backend: the bridge's own web app calls POST /claim after a burn (01 §5). Whether it releases
 * without that call is the S00 lane test; either way the worker sends the same call QIE's UI makes, once, after the
 * lane's p90 (54 s) with no release, and always with the burn's own sender as the recipient.
 */
export async function nudgeBscClaim(burnTx: string, recipient: string): Promise<boolean> {
  try {
    const response = await fetch(`${BSC_LANE.api}/claim`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ originTx: burnTx.toLowerCase(), recipient }),
      signal: AbortSignal.timeout(10_000),
    });
    console.log(`[nudge] /claim ${burnTx.slice(0, 10)}… → ${response.status}`);
    return response.ok;
  } catch (error) {
    console.warn("[nudge] /claim failed", error instanceof Error ? error.message : error);
    return false;
  }
}
