import { PrivyClient } from "@privy-io/node";
import { getAddress, isAddress } from "viem";
import { z } from "zod";

import { clientEnv, serverEnv } from "@/config/env";
import { getSession } from "@/server/auth/session";

/**
 * Sign-in through Privy (S1): the browser sends Privy's identity token and the wallet it is using; the token is
 * verified here against Privy's published keys (cached; no call to Privy per request), the wallet must be one of
 * that person's linked wallets (a passkey wallet Privy created, or a wallet that signed Privy's sign-in message),
 * and our own session cookie then names it. Every other API route keeps reading `session.address`.
 */

const body = z.object({ identityToken: z.string().min(20), address: z.string() });

const globals = globalThis as unknown as { __todokuPrivy?: PrivyClient };

function privy(): PrivyClient | null {
  const appId = clientEnv.NEXT_PUBLIC_PRIVY_APP_ID;
  const appSecret = serverEnv().PRIVY_APP_SECRET;
  if (!appId || !appSecret) return null;
  globals.__todokuPrivy ??= new PrivyClient({ appId, appSecret });
  return globals.__todokuPrivy;
}

export async function POST(request: Request) {
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success || !isAddress(parsed.data.address)) {
    return Response.json({ error: { code: "bad_request", message: "Sign in again" } }, { status: 400 });
  }
  const client = privy();
  if (!client) return Response.json({ error: { code: "not_configured", message: "Sign-in is unavailable right now" } }, { status: 503 });

  let wallets: string[];
  try {
    const user = await client.utils().auth().verifyIdentityToken(parsed.data.identityToken);
    wallets = (user.linked_accounts ?? [])
      .filter((a): a is typeof a & { type: "wallet"; address: string } => a.type === "wallet" && "address" in a && typeof a.address === "string")
      .filter((a) => !("chain_type" in a) || a.chain_type === "ethereum")
      .map((a) => a.address.toLowerCase());
  } catch {
    return Response.json({ error: { code: "bad_token", message: "Sign in again" } }, { status: 401 });
  }

  const address = getAddress(parsed.data.address);
  if (!wallets.includes(address.toLowerCase())) {
    return Response.json({ error: { code: "not_your_wallet", message: "That wallet isn’t linked to this sign-in" } }, { status: 403 });
  }

  const session = await getSession();
  session.address = address;
  session.nonce = undefined;
  await session.save();
  return Response.json({ address });
}
