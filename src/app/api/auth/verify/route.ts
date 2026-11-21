import { connection } from "next/server";
import { type Hex, getAddress, isAddressEqual, recoverMessageAddress } from "viem";
import { parseSiweMessage, validateSiweMessage } from "viem/siwe";
import { z } from "zod";

import { SESSION } from "@/config/constants";
import { getSession, isOperator } from "@/server/auth/session";

/**
 * POST /api/auth/verify: checks a signed SIWE message (EIP-4361) and signs the wallet in.
 * The message must name this site, carry the nonce we issued, be fresh, and be signed by the address it names.
 * The signature is recovered locally (QIE Wallet and browser wallets are plain accounts), so no contract call is
 * needed on QIE.
 */

const body = z.object({
  message: z.string().min(1).max(2_000),
  signature: z.string().regex(/^0x[0-9a-fA-F]+$/),
});

export async function POST(request: Request) {
  await connection();
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "bad_request" }, { status: 400 });

  const session = await getSession();
  const nonce = session.nonce;
  // A nonce works once, whatever happens next.
  session.nonce = undefined;
  await session.save();
  if (!nonce) return Response.json({ error: "no_nonce" }, { status: 401 });

  const message = parseSiweMessage(parsed.data.message);
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? "";
  const fresh =
    message.issuedAt instanceof Date && Date.now() - message.issuedAt.getTime() < SESSION.messageMaxAgeSeconds * 1000;
  const valid =
    fresh &&
    validateSiweMessage({ message, domain: host, nonce, time: new Date() }) &&
    Boolean(message.address);
  if (!valid || !message.address) return Response.json({ error: "invalid_message" }, { status: 401 });

  const signer = await recoverMessageAddress({
    message: parsed.data.message,
    signature: parsed.data.signature as Hex,
  }).catch(() => null);
  if (!signer || !isAddressEqual(signer, message.address)) {
    return Response.json({ error: "bad_signature" }, { status: 401 });
  }

  session.address = getAddress(message.address);
  await session.save();
  return Response.json({ address: session.address, isOperator: isOperator(session.address) });
}
