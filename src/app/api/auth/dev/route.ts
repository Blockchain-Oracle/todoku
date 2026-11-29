import { getAddress, isAddress } from "viem";

import { serverEnv } from "@/config/env";
import { getSession } from "@/server/auth/session";

/**
 * Local development only (404 anywhere else): sign the session in as an address, so signed-in screens can be
 * screenshotted without a passkey. Pairs with NEXT_PUBLIC_DEV_AS_ADDRESS in use-connection.ts.
 */
export async function POST(request: Request): Promise<Response> {
  if (process.env.NODE_ENV !== "development" || serverEnv().APP_ENV !== "development") return new Response(null, { status: 404 });
  const { address } = (await request.json().catch(() => ({}))) as { address?: string };
  if (!address || !isAddress(address)) return Response.json({ error: "bad_request" }, { status: 400 });
  const session = await getSession();
  session.address = getAddress(address);
  await session.save();
  return Response.json({ address: session.address });
}
