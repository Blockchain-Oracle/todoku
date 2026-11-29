import { connection } from "next/server";
import { getAddress, isAddress } from "viem";

import { holdingsOf } from "@/server/wallet/holdings";

/** GET /api/wallet/[address]: every official QIE token the address holds, valued in dollars and naira (public data). */
export async function GET(_request: Request, ctx: { params: Promise<{ address: string }> }) {
  await connection();
  const { address } = await ctx.params;
  if (!isAddress(address)) return Response.json({ error: "bad_request" }, { status: 400 });
  const holdings = await holdingsOf(getAddress(address));
  return Response.json({ holdings }, { headers: { "cache-control": "private, max-age=10" } });
}
