import { connection } from "next/server";
import { generateSiweNonce } from "viem/siwe";

import { getSession } from "@/server/auth/session";

/** GET /api/auth/nonce: a fresh one-time value for the next sign-in message, remembered in the session cookie. */
export async function GET() {
  await connection();
  const session = await getSession();
  session.nonce = generateSiweNonce();
  await session.save();
  return Response.json({ nonce: session.nonce }, { headers: { "cache-control": "no-store" } });
}
