import "server-only";

import { z } from "zod";

import { EVM_SOURCE_CHAINS } from "@/engine/chains";
import { normaliseToken, QIE_FAMILY, QIE_RESCUE_TOKENS, type Token, tokenKey } from "@/engine/tokens";
import { QIE_CHAIN_ID } from "@/config/qie";

/**
 * Token lists from Relay's currencies API (keyless; context/bridge/07 §4.1), trimmed, overridden by QIE's official
 * table and cached in memory. Nothing is fetched at build time: callers sit behind `connection()`.
 */

const RELAY_CURRENCIES = "https://api.relay.link/currencies/v2";
const POPULAR_TTL_MS = 6 * 60 * 60 * 1000;
const SEARCH_TTL_MS = 60 * 1000;
const POPULAR_PER_CHAIN = 16;

const relayCurrency = z.object({
  chainId: z.number(),
  address: z.string(),
  symbol: z.string(),
  name: z.string(),
  decimals: z.number(),
  metadata: z.object({ logoURI: z.string().optional(), verified: z.boolean().optional() }).partial().optional(),
});

async function relayCurrencies(body: Record<string, unknown>): Promise<Token[]> {
  const response = await fetch(RELAY_CURRENCIES, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(8_000),
    cache: "no-store",
  });
  if (!response.ok) throw new Error(`relay currencies ${response.status}`);
  const rows = z.array(relayCurrency).parse(await response.json());
  return rows.flatMap((row) => {
    const token = normaliseToken({
      chainId: row.chainId,
      address: row.address,
      symbol: row.symbol,
      name: row.name,
      decimals: row.decimals,
      logo: row.metadata?.logoURI,
    });
    return token ? [token] : [];
  });
}

type Cached<T> = { at: number; value: T };
const popularCache = new Map<number, Cached<Token[]>>();
const searchCache = new Map<string, Cached<Token[]>>();

function dedupe(tokens: Token[]): Token[] {
  const seen = new Set<string>();
  return tokens.filter((t) => {
    const key = tokenKey(t);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

async function popularFor(chainId: number): Promise<Token[]> {
  const cached = popularCache.get(chainId);
  if (cached && Date.now() - cached.at < POPULAR_TTL_MS) return cached.value;
  const family = QIE_FAMILY.filter((t) => t.chainId === chainId);
  try {
    const listed = await relayCurrencies({ chainIds: [chainId], verified: true, defaultList: true, limit: POPULAR_PER_CHAIN });
    const value = dedupe([...listed, ...family]);
    popularCache.set(chainId, { at: Date.now(), value });
    return value;
  } catch (error) {
    console.warn(`[tokens] popular ${chainId} failed`, error instanceof Error ? error.message : error);
    return cached?.value ?? family;
  }
}

/** The tokens the picker lists and the balance reads cover: QIE's own and the popular ones on every EVM chain. */
export async function popularTokens(): Promise<Token[]> {
  const lists = await Promise.all(EVM_SOURCE_CHAINS.map((c) => popularFor(c.id)));
  const qie = [...QIE_FAMILY.filter((t) => t.chainId === QIE_CHAIN_ID), ...QIE_RESCUE_TOKENS];
  return dedupe([...qie, ...lists.flat()]);
}

/** Search by name, symbol or address across the EVM chains. */
export async function searchTokens(term: string): Promise<Token[]> {
  const key = term.trim().toLowerCase();
  if (key.length < 2) return [];
  const cached = searchCache.get(key);
  if (cached && Date.now() - cached.at < SEARCH_TTL_MS) return cached.value;
  const value = dedupe(
    await relayCurrencies({ chainIds: EVM_SOURCE_CHAINS.map((c) => c.id), term: key, limit: 40, verified: !/^0x[0-9a-f]{40}$/.test(key) }),
  );
  searchCache.set(key, { at: Date.now(), value });
  return value;
}
