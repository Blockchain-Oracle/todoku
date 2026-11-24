import { connection } from "next/server";

import { OAUTH } from "@/config/constants";
import { exchangeCode, refreshTokens } from "@/server/oauth/grants";
import { oauthError, oauthJson, preflight, readParams } from "@/server/oauth/http";
import { clientIp, rateLimit } from "@/server/rate-limit";

/** POST /api/oauth/token: an app trades its code (or refresh token) for tokens (S13b). */
export async function POST(request: Request) {
  await connection();
  if (!rateLimit(`oauth-token:${clientIp(request)}`, OAUTH.requestsPerIpPerMinute, 60_000).ok) {
    return oauthError("slow_down", "Too many requests. Wait a minute.", 429);
  }
  const params = await readParams(request);
  if (!params) return oauthError("invalid_request");
  const grantType = params.get("grant_type");

  if (grantType === "authorization_code") {
    const code = params.get("code");
    const clientId = params.get("client_id");
    const redirectUri = params.get("redirect_uri");
    const codeVerifier = params.get("code_verifier");
    if (!code || !clientId || !redirectUri || !codeVerifier) return oauthError("invalid_request", "code, client_id, redirect_uri and code_verifier are required");
    const result = await exchangeCode({ code, clientId, redirectUri, codeVerifier, resource: params.get("resource") });
    return result.ok ? oauthJson(result.tokens) : oauthError(result.error);
  }

  if (grantType === "refresh_token") {
    const refreshToken = params.get("refresh_token");
    if (!refreshToken) return oauthError("invalid_request", "refresh_token is required");
    const result = await refreshTokens({ refreshToken, clientId: params.get("client_id") });
    return result.ok ? oauthJson(result.tokens) : oauthError(result.error);
  }

  return oauthError("unsupported_grant_type");
}

export const OPTIONS = preflight;
