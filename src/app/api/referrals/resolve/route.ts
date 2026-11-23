import { connection } from "next/server";

import { resolveRef } from "@/server/rewards/referral";
import { clientIp, rateLimit } from "@/server/rate-limit";

/**
 * GET /api/referrals/resolve?code=jun.qie: who shared an invite link, as it is shown ("Invited by jun.qie"). Only
 * the display name: the link's owner chose to share it.
 */
export async function GET(request: Request) {
  await connection();
  if (!rateLimit(`ref:${clientIp(request)}`, 10, 60_000).ok) return Response.json({ error: "rate_limited" }, { status: 429 });
  const code = new URL(request.url).searchParams.get("code") ?? "";
  const resolved = await resolveRef(code).catch(() => null);
  if (!resolved) return Response.json({ error: "not_found" }, { status: 404 });
  return Response.json(
    { code: code.trim().toLowerCase(), display: resolved.display },
    { headers: { "cache-control": "public, max-age=300" } },
  );
}
