import { eq } from "drizzle-orm";
import type { Address } from "viem";

import { QIE_APIS } from "@/config/chain";
import { serverEnv } from "@/config/env";
import { db } from "@/server/db/client";
import { wallets } from "@/server/db/schema";

/**
 * QIE ID through the keyless public API (qie-integration.md §4.1): reverse name lookup, paid tier and the
 * KYC-verified flag. The API allows 30 requests per minute per IP, so results are cached on the wallet row.
 */

const BASE = `${QIE_APIS.qieId}/api/v1/domains/public`;
const IDENTITY_CACHE_MS = 10 * 60 * 1000;

export interface Identity {
  address: Address;
  qieName: string | null;
  isPaidId: boolean;
  verified: boolean;
}

async function getJson(path: string): Promise<{ status: number; body: unknown }> {
  const response = await fetch(`${BASE}${path}`, { signal: AbortSignal.timeout(8_000), cache: "no-store" });
  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    body = null;
  }
  return { status: response.status, body };
}

async function fetchIdentity(address: Address): Promise<Identity> {
  const kycMode = serverEnv().QIE_ID_KYC_MODE === "sandbox" ? "?mode=sandbox" : "";
  const [resolution, verified] = await Promise.all([
    getJson(`/resolution/${address}`),
    getJson(`/verified/${address}${kycMode}`),
  ]);
  const domains =
    ((resolution.body as { data?: { domains?: Array<{ domainName?: string; domainType?: string }> } } | null)?.data
      ?.domains ?? []);
  const paid = domains.find((d) => d.domainType === "paid");
  const primary = paid ?? domains[0];
  const isVerified = Boolean((verified.body as { data?: { verified?: boolean } } | null)?.data?.verified);
  return {
    address,
    qieName: primary?.domainName ?? null,
    isPaidId: Boolean(paid),
    verified: isVerified,
  };
}

/** Cached identity for a wallet; refreshes from the API at most every 10 minutes. */
export async function identityFor(address: Address): Promise<Identity> {
  const key = address.toLowerCase();
  const [row] = await db().select().from(wallets).where(eq(wallets.address, key)).limit(1);
  const fresh = row?.identityCheckedAt && Date.now() - row.identityCheckedAt.getTime() < IDENTITY_CACHE_MS;
  if (row && fresh) {
    return {
      address,
      qieName: row.qieName,
      isPaidId: row.isPaidId,
      verified: Boolean(row.verifiedUntil && row.verifiedUntil.getTime() > Date.now()),
    };
  }

  try {
    const identity = await fetchIdentity(address);
    const verifiedUntil = identity.verified ? new Date(Date.now() + IDENTITY_CACHE_MS) : null;
    await db()
      .insert(wallets)
      .values({
        address: key,
        qieName: identity.qieName,
        isPaidId: identity.isPaidId,
        verifiedUntil,
        identityCheckedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: wallets.address,
        set: { qieName: identity.qieName, isPaidId: identity.isPaidId, verifiedUntil, identityCheckedAt: new Date() },
      });
    return identity;
  } catch {
    // The API is down or rate-limited: fall back to what we knew, or treat the wallet as unverified.
    return {
      address,
      qieName: row?.qieName ?? null,
      isPaidId: row?.isPaidId ?? false,
      verified: Boolean(row?.verifiedUntil && row.verifiedUntil.getTime() > Date.now()),
    };
  }
}

/** The wallet that owns a `.qie` name (QIE ID public lookup), or null when nobody does. */
export async function ownerOfQieName(name: string): Promise<Address | null> {
  if (!/^[a-z0-9-]+\.qie$/i.test(name)) return null;
  try {
    const { status, body } = await getJson(`/lookup/${encodeURIComponent(name.toLowerCase())}`);
    const owner = (body as { data?: { owner?: string } } | null)?.data?.owner;
    return status === 200 && owner && /^0x[0-9a-fA-F]{40}$/.test(owner) ? (owner as Address) : null;
  } catch {
    return null;
  }
}
