import "server-only";

import { z } from "zod";

/** USD prices from DefiLlama's keyless coins API (it prices QIE and WQIE: context/bridge/07 §4.4), cached 60 s. */

const TTL_MS = 60_000;
const cache = new Map<string, { at: number; price: number | null }>();
const schema = z.object({ coins: z.record(z.string(), z.object({ price: z.number() })) });

export async function prices(keys: string[]): Promise<Record<string, number>> {
  const now = Date.now();
  const missing = keys.filter((k) => {
    const hit = cache.get(k);
    return !hit || now - hit.at > TTL_MS;
  });
  for (let i = 0; i < missing.length; i += 60) {
    const chunk = missing.slice(i, i + 60);
    try {
      const response = await fetch(`https://coins.llama.fi/prices/current/${chunk.map(encodeURIComponent).join(",")}`, {
        signal: AbortSignal.timeout(6_000),
        cache: "no-store",
      });
      if (!response.ok) throw new Error(`llama ${response.status}`);
      const { coins } = schema.parse(await response.json());
      for (const key of chunk) cache.set(key, { at: now, price: coins[key]?.price ?? null });
    } catch (error) {
      console.warn("[prices] failed", error instanceof Error ? error.message : error);
    }
  }
  const out: Record<string, number> = {};
  for (const key of keys) {
    const price = cache.get(key)?.price;
    if (typeof price === "number") out[key] = price;
  }
  return out;
}
