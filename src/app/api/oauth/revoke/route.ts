import { connection } from "next/server";

import { OAUTH } from "@/config/constants";
import { revokeToken } from "@/server/oauth/grants";
import { OPEN_CORS, oauthError, preflight, readParams } from "@/server/oauth/http";
import { clientIp, rateLimit } from "@/server/rate-limit";

/** POST /api/oauth/revoke (RFC 7009): an app signs out. Always 200, even for an unknown token. */
export async function POST(request: Request) {
  await connection();
  if (!rateLimit(`oauth-token:${clientIp(request)}`, OAUTH.requestsPerIpPerMinute, 60_000).ok) {
    return oauthError("slow_down", "Too many requests. Wait a minute.", 429);
  }
  const params = await readParams(request);
  const token = params?.get("token");
  if (!token) return oauthError("invalid_request", "token is required");
  await revokeToken(token);
  return new Response(null, { status: 200, headers: { ...OPEN_CORS, "cache-control": "no-store" } });
}

export const OPTIONS = preflight;
