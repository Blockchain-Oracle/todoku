import { connection } from "next/server";

import { OAUTH } from "@/config/constants";
import { registerClient } from "@/server/oauth/clients";
import { oauthError, oauthJson, preflight } from "@/server/oauth/http";
import { clientIp, rateLimit } from "@/server/rate-limit";

/**
 * POST /api/oauth/register (RFC 7591): for AI apps that don't publish a client metadata document. Public clients
 * only; the sign-in page shows them as unverified.
 */
export async function POST(request: Request) {
  await connection();
  if (!rateLimit(`oauth-register:${clientIp(request)}`, OAUTH.registrationsPerIpPerHour, 3_600_000).ok) {
    return oauthError("slow_down", "Too many registrations. Try again later.", 429);
  }
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body !== "object") return oauthError("invalid_client_metadata", "Send the client metadata as JSON");
  const result = await registerClient(body);
  if (!result.ok) return oauthError(result.error, result.description);
  return oauthJson(
    {
      client_id: result.client.clientId,
      client_id_issued_at: Math.floor(Date.now() / 1000),
      client_name: result.client.name,
      redirect_uris: result.client.redirectUris,
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
      scope: OAUTH.scope,
    },
    201,
  );
}

export const OPTIONS = preflight;
