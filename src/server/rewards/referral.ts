import { randomInt } from "node:crypto";

import { and, desc, eq, isNull, lt, ne, sql } from "drizzle-orm";
import { type Address, getAddress } from "viem";

import { QIE_NETWORKS } from "@/config/chain";
import { REWARDS } from "@/config/constants";
import { serverEnv } from "@/config/env";
import { shortAddress } from "@/lib/format";
import { activeNetwork } from "@/server/chain/network";
import { db } from "@/server/db/client";
import { orders, wallets } from "@/server/db/schema";
import { ownerOfQieName } from "@/server/identity/qie-id";
import { rateLimit } from "@/server/rate-limit";
import type { OrderRow } from "@/server/orders/transition";

import type { RewardTermsSnapshot } from "./math";

/**
 * Referral (C21). Every wallet gets an invite link, `/?ref=<name.qie or code>`. The link only travels with the
 * new wallet's orders; the referrer is recorded when that wallet's first paid order is released (its own payment
 * proves the wallet is real and is theirs). Once set, never changed. Wallets that fund each other don't count.
 */

function newCode(): string {
  const a = REWARDS.refCodeAlphabet;
  return Array.from({ length: REWARDS.refCodeLength }, () => a[randomInt(a.length)]).join("");
}

/** This wallet's invite code, made on first use. */
export async function ensureRefCode(wallet: Address): Promise<string> {
  const address = wallet.toLowerCase();
  await db().insert(wallets).values({ address }).onConflictDoNothing();
  for (let attempt = 0; attempt < 5; attempt++) {
    const [row] = await db().select({ code: wallets.refCode }).from(wallets).where(eq(wallets.address, address)).limit(1);
    if (row?.code) return row.code;
    try {
      await db()
        .update(wallets)
        .set({ refCode: newCode() })
        .where(and(eq(wallets.address, address), isNull(wallets.refCode)));
    } catch {
      // Another wallet already has that code: draw again.
    }
  }
  throw new Error("Couldn’t make an invite code");
}

export interface ResolvedRef {
  address: Address;
  /** How the invite is shown: "jun.qie" or "0x1234…abcd". */
  display: string;
}

type NameCache = Map<string, { at: number; owner: Address | null }>;
const nameGlobals = globalThis as unknown as { __todokuNameCache?: NameCache };
const nameCache: NameCache = (nameGlobals.__todokuNameCache ??= new Map());

/** QIE ID name lookups, cached an hour (misses too) and limited server-wide, so a stranger can't use up the quota. */
async function lookupName(name: string): Promise<Address | null> {
  const cached = nameCache.get(name);
  if (cached && Date.now() - cached.at < 60 * 60_000) return cached.owner;
  if (!rateLimit("qie-id:name-lookups", REWARDS.nameLookupsPerMinute, 60_000).ok) return null;
  const owner = await ownerOfQieName(name);
  nameCache.set(name, { at: Date.now(), owner });
  if (nameCache.size > 5_000) nameCache.delete(nameCache.keys().next().value!);
  return owner;
}

/** `jun.qie` or a code → the wallet that shared it. */
export async function resolveRef(raw: string): Promise<ResolvedRef | null> {
  const code = raw.trim().toLowerCase();
  if (!code || code.length > 64) return null;
  if (code.endsWith(".qie")) {
    // The wallet we saw holding the name most recently, else QIE ID's own lookup (sparingly: its quota is shared
    // with every identity check this server makes).
    const [known] = await db()
      .select({ address: wallets.address })
      .from(wallets)
      .where(sql`lower(${wallets.qieName}) = ${code}`)
      .orderBy(desc(wallets.identityCheckedAt))
      .limit(1);
    if (known) return { address: getAddress(known.address), display: code };
    const owner = await lookupName(code);
    return owner ? { address: owner, display: code } : null;
  }
  if (!/^[a-z0-9]{4,16}$/.test(code)) return null;
  const [row] = await db()
    .select({ address: wallets.address, qieName: wallets.qieName })
    .from(wallets)
    .where(eq(wallets.refCode, code))
    .limit(1);
  if (!row) return null;
  const address = getAddress(row.address);
  return { address, display: row.qieName ?? shortAddress(address) };
}

/**
 * Has either wallet sent the other QIE or a token? (Blockscout, first page of each wallet's incoming transfers.)
 * True means "probably one person". Null means the explorer couldn't say; local development has no explorer.
 */
export async function walletsLinked(a: Address, b: Address): Promise<boolean | null> {
  if (serverEnv().QIE_RPC_URL && serverEnv().APP_ENV === "development") return false;
  const api = `${QIE_NETWORKS[activeNetwork()].explorerUrl}/api/v2/addresses`;
  const sentTo = async (from: Address, to: Address): Promise<boolean | null> => {
    for (const path of [`${to}/transactions?filter=to`, `${to}/token-transfers?filter=to`]) {
      try {
        const response = await fetch(`${api}/${path}`, { signal: AbortSignal.timeout(6_000), cache: "no-store" });
        if (!response.ok) return null;
        const body = (await response.json()) as { items?: { from?: { hash?: string } }[] };
        if ((body.items ?? []).some((item) => item.from?.hash?.toLowerCase() === from.toLowerCase())) return true;
      } catch {
        return null;
      }
    }
    return false;
  };
  const [ab, ba] = await Promise.all([sentTo(a, b), sentTo(b, a)]);
  if (ab || ba) return true;
  return ab === null || ba === null ? null : false;
}

/**
 * Who invited the payer of this released order, recording it the first time. A referral counts only for a wallet
 * whose first paid order this is, that arrived with someone else's link, and that the inviter hasn't funded.
 */
export async function referrerFor(order: OrderRow): Promise<Address | null> {
  const payer = order.payer;
  const [row] = await db().select({ referrer: wallets.referrer }).from(wallets).where(eq(wallets.address, payer)).limit(1);
  if (row?.referrer) return getAddress(row.referrer);

  const ref = (order.terms as RewardTermsSnapshot | null)?.ref?.toLowerCase();
  if (!ref || ref === payer || !order.paidAt) return null;

  const [earlier] = await db()
    .select({ n: sql<number>`count(*)::int` })
    .from(orders)
    .where(and(eq(orders.payer, payer), ne(orders.id, order.id), lt(orders.paidAt, order.paidAt)));
  if ((earlier?.n ?? 0) > 0) return null; // Not a new wallet: links bring new people only.

  const linked = await walletsLinked(getAddress(payer), getAddress(ref));
  if (linked) {
    console.warn(`[referral] ${payer} and ${ref} have funded each other; no referral`);
    return null;
  }
  if (linked === null) console.warn(`[referral] explorer couldn’t check ${payer} ↔ ${ref}; recording the referral`);

  await db().insert(wallets).values({ address: payer }).onConflictDoNothing();
  const [set] = await db()
    .update(wallets)
    .set({ referrer: ref, referredAt: new Date() })
    .where(and(eq(wallets.address, payer), isNull(wallets.referrer)))
    .returning({ referrer: wallets.referrer });
  return set?.referrer ? getAddress(set.referrer) : null;
}

/** Whether an invite link could still count for this wallet: it has no inviter yet and has never paid before. */
export async function canBeReferred(wallet: Address): Promise<boolean> {
  const address = wallet.toLowerCase();
  const [row] = await db().select({ referrer: wallets.referrer }).from(wallets).where(eq(wallets.address, address)).limit(1);
  if (row?.referrer) return false;
  const [paid] = await db()
    .select({ n: sql<number>`count(*)::int` })
    .from(orders)
    .where(and(eq(orders.payer, address), sql`${orders.paidAt} is not null`));
  return (paid?.n ?? 0) === 0;
}

