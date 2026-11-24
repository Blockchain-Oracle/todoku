import { OAUTH } from "@/config/constants";
import { GuardError, assertNotPaused } from "@/server/orders/guards";

import { clientLabel, redirectAllowed, resolveClient } from "./clients";
import { isOurResource } from "./config";
import { createRequest, errorRedirect } from "./grants";

/**
 * GET /oauth/authorize, checked in the order the OAuth spec asks: first who the app is and where it wants the answer
 * (if either is wrong, nobody is redirected anywhere; the page explains), then everything else (answered to the app).
 */

export type AuthorizeOutcome =
  | { kind: "page_error"; reason: "unknown_app" | "bad_redirect" | "bad_request" | "paused" }
  | { kind: "redirect"; url: string }
  | { kind: "consent"; requestId: string };

export const consentCookie = (requestId: string) => `todoku_oauth_${requestId.slice(0, 8)}`;

export async function startAuthorization(params: URLSearchParams): Promise<AuthorizeOutcome> {
  try {
    await assertNotPaused(["surface:mcp", "surface:mcp_auth"]);
  } catch (error) {
    if (error instanceof GuardError) return { kind: "page_error", reason: "paused" };
    throw error;
  }
  const client = await resolveClient(params.get("client_id") ?? "");
  if (!client) return { kind: "page_error", reason: "unknown_app" };
  const redirectUri = params.get("redirect_uri") ?? "";
  if (!redirectUri || !redirectAllowed(client, redirectUri)) return { kind: "page_error", reason: "bad_redirect" };

  const state = params.get("state");
  // Errors go back to a checked app; an app that registered itself only leaves Todoku after the person chose to, so
  // a crafted link can't bounce visitors straight to wherever it registered.
  const back = (error: string, description: string): AuthorizeOutcome =>
    client.kind === "cimd" ? { kind: "redirect", url: errorRedirect(redirectUri, state, error, description) } : { kind: "page_error", reason: "bad_request" };
  if (params.get("response_type") !== "code") return back("unsupported_response_type", "Only response_type=code is supported");
  const challenge = params.get("code_challenge") ?? "";
  if (params.get("code_challenge_method") !== "S256" || !/^[A-Za-z0-9_-]{43}$/.test(challenge)) {
    return back("invalid_request", "PKCE with S256 is required");
  }
  const resource = params.get("resource");
  if (resource !== null && !isOurResource(resource)) return back("invalid_target", "Tokens are only issued for Todoku's MCP endpoint");
  // There is one scope. Others asked for (openid, offline_access…) are dropped, not refused.
  const scopes = [OAUTH.scope];

  const requestId = await createRequest({
    clientId: client.clientId,
    clientLabel: clientLabel(client),
    redirectUri,
    state,
    codeChallenge: challenge,
    scopes,
  });
  return { kind: "consent", requestId };
}
