import { connection } from "next/server";
import { getAddress, isAddress } from "viem";

import { loanPlan } from "@/server/lend";
import { clientIp, rateLimit } from "@/server/rate-limit";

/**
 * GET /api/loan?address=0x…&need=<micro-QUSDC> (C11): what borrowing the bill's QUSDC on QIELend would take for this
 * wallet: the market (price and its age, collateral factor, rate, pool), the steps still to sign, the health after
 * borrowing, and anything that stops it. Read-only and public chain data, so no session; the browser asks again
 * after every step it signs.
 */
export async function GET(request: Request) {
  await connection();
  const limit = rateLimit(`loan:${clientIp(request)}`, 60, 60_000);
  if (!limit.ok) return Response.json({ error: "slow_down" }, { status: 429 });
  const url = new URL(request.url);
  const address = url.searchParams.get("address") ?? "";
  const need = url.searchParams.get("need") ?? "";
  if (!isAddress(address) || !/^\d{1,12}$/.test(need)) return Response.json({ error: "bad_request" }, { status: 400 });
  const plan = await loanPlan(getAddress(address), BigInt(need));
  return Response.json(plan, { headers: { "cache-control": "no-store" } });
}
