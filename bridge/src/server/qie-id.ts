import "server-only";

import { getAddress, isAddress, parseAbi, zeroAddress } from "viem";

import { QIE_APIS, QIE_CHAIN_ID } from "@/config/qie";
import { publicClient } from "@/server/chain/clients";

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

/**
 * Forward lookup (name.qie → address), the official Snap's recipe (context/02-wallet-and-identity/qie-id.md): the free
 * IDs' record store, then the paid one, keys `evm` then `qie`; the first non-empty, non-zero address wins. The paid
 * store reverts "domain expired" for wallet-type names, which just means "not here".
 */
const RECORD_STORES = ["0x8777d01d509D0eA71FB38F88F79867da558d5018", "0xCFBcBCA93c607590b211c81C7DBcdbd7eD6CC6ED"] as const;
const metadataAbi = parseAbi(["function resolveMetadata(string domain_, string key_) view returns (string)"]);
export const QIE_NAME = /^[a-z0-9-]+\.qie$/;

const forward = new Map<string, { at: number; address: string | null }>();

export async function addressForQieName(input: string): Promise<string | null> {
  const name = input.trim().toLowerCase();
  if (!QIE_NAME.test(name)) return null;
  const hit = forward.get(name);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.address;
  const client = publicClient(QIE_CHAIN_ID);
  let found: string | null = null;
  outer: for (const store of RECORD_STORES) {
    for (const key of ["evm", "qie"]) {
      const value = await client.readContract({ address: store, abi: metadataAbi, functionName: "resolveMetadata", args: [name, key] }).catch(() => "");
      if (value && isAddress(value) && value.toLowerCase() !== zeroAddress) {
        found = getAddress(value);
        break outer;
      }
    }
  }
  forward.set(name, { at: Date.now(), address: found });
  return found;
}
