import { connection } from "next/server";
import { getAddress, isAddress } from "viem";

import { identityFor } from "@/server/identity/qie-id";

/** GET /api/identity/[address]: the wallet's QIE ID name and badges (cached on the wallet row for 10 minutes). */
export async function GET(_request: Request, ctx: { params: Promise<{ address: string }> }) {
  await connection();
  const { address } = await ctx.params;
  if (!isAddress(address)) return Response.json({ error: "bad_address" }, { status: 400 });
  try {
    const identity = await identityFor(getAddress(address));
    return Response.json(identity, { headers: { "cache-control": "private, max-age=60" } });
  } catch {
    // QIE ID unreachable: show the wallet without a name rather than failing the screen.
    return Response.json({ address: getAddress(address), qieName: null, isPaidId: false, verified: false });
  }
}
