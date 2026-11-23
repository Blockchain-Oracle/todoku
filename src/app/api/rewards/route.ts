import { connection } from "next/server";

import { sessionAddress } from "@/server/auth/session";
import { rewardsSummary } from "@/server/rewards";

/** GET /api/rewards: the signed-in wallet's cashback, referrals, tier and invite code (C12, C21). */
export async function GET() {
  await connection();
  const wallet = await sessionAddress();
  if (!wallet) return Response.json({ error: "signed_out" }, { status: 401 });
  return Response.json(await rewardsSummary(wallet), { headers: { "cache-control": "no-store, private" } });
}
