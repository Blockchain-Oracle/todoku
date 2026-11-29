import "server-only";

import { QIE_APIS } from "@/config/qie";

/**
 * Reverse lookup of a wallet's .qie name through QIE ID's keyless public API (pattern: Todoku's
 * src/server/identity/qie-id.ts). The API allows 30 requests a minute per IP, so answers are cached for 10 minutes.
 * An empty answer is a 200 with no domains; any other status is an outage, not "no name".
 */

const TTL_MS = 10 * 60 * 1000;
const cache = new Map<string, { at: number; name: string | null }>();

export async function qieNameFor(address: string): Promise<string | null> {
  const key = address.toLowerCase();
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.name;
  const response = await fetch(`${QIE_APIS.qieId}/api/v1/domains/public/resolution/${address}`, {
    signal: AbortSignal.timeout(6_000),
    cache: "no-store",
  });
  if (response.status !== 200) throw new Error(`QIE ID answered ${response.status}`);
  const body = (await response.json()) as { data?: { domains?: Array<{ domainName?: string; domainType?: string }> } };
  const domains = body.data?.domains ?? [];
  const primary = domains.find((d) => d.domainType === "paid") ?? domains[0];
  const raw = primary?.domainName ?? null;
  const name = raw ? (raw.endsWith(".qie") ? raw : `${raw}.qie`) : null;
  cache.set(key, { at: Date.now(), name });
  return name;
}
