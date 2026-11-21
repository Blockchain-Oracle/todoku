import { type SessionOptions, getIronSession } from "iron-session";
import { cookies } from "next/headers";
import { type Address, getAddress } from "viem";

import { SESSION } from "@/config/constants";
import { serverEnv } from "@/config/env";

/**
 * Wallet sign-in sessions (plan D27): a SIWE signature proves the wallet, and an encrypted, http-only cookie
 * (iron-session) remembers it. Sessions guard what must stay private (tokens, PINs, history, support threads)
 * and the operator console.
 */

export interface SessionData {
  /** The signed-in wallet, checksummed. */
  address?: Address;
  /** The one-time value the next sign-in message must carry. */
  nonce?: string;
}

function options(): SessionOptions {
  const env = serverEnv();
  if (!env.SESSION_SECRET || env.SESSION_SECRET.length < 32) {
    throw new Error("SESSION_SECRET must be set (at least 32 characters)");
  }
  return {
    password: env.SESSION_SECRET,
    cookieName: SESSION.cookieName,
    ttl: SESSION.ttlSeconds,
    cookieOptions: {
      httpOnly: true,
      sameSite: "lax",
      secure: env.APP_ENV !== "development",
      path: "/",
    },
  };
}

export async function getSession() {
  return getIronSession<SessionData>(await cookies(), options());
}

/** The signed-in wallet for this request, or null. */
export async function sessionAddress(): Promise<Address | null> {
  const session = await getSession();
  return session.address ?? null;
}

/** Operator wallets (`OPS_WALLETS`, comma-separated) may open /ops. */
export function isOperator(address: string | null | undefined): boolean {
  if (!address) return false;
  const list = (serverEnv().OPS_WALLETS ?? "")
    .split(",")
    .map((a) => a.trim())
    .filter(Boolean)
    .map((a) => a.toLowerCase());
  return list.includes(getAddress(address).toLowerCase());
}

/** The signed-in operator's wallet, or a ready 401/403 response for the route to return. */
export async function requireOperator(): Promise<{ address: Address } | { response: Response }> {
  const address = await sessionAddress();
  if (!address) return { response: Response.json({ error: { code: "signed_out" } }, { status: 401 }) };
  if (!isOperator(address)) return { response: Response.json({ error: { code: "forbidden" } }, { status: 403 }) };
  return { address };
}
