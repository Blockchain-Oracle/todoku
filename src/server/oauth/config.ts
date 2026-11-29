import { type OAuthMetadata, buildOAuthProtectedResourceMetadata, getOAuthProtectedResourceMetadataUrl } from "@modelcontextprotocol/server";

import { OAUTH } from "@/config/constants";
import { clientEnv } from "@/config/env";
import { MCP_PATH, mcpOrigin } from "@/mcp/url";

/**
 * Agent sign-in: Todoku is its own OAuth authorization server for its MCP endpoint. The wallet is the login: one
 * signed message on Todoku's page. Everything is built from NEXT_PUBLIC_APP_URL, never from request headers.
 */

export function issuer(): string {
  return new URL(clientEnv.NEXT_PUBLIC_APP_URL).origin;
}

/**
 * The MCP endpoint every token is issued for (RFC 8707), on its own host: exactly what people paste into their AI app
 * (https://mcp.todokupay.xyz/mcp). The authorization server stays the main site; the resource metadata says so.
 */
export function mcpResource(): URL {
  return new URL(MCP_PATH, mcpOrigin());
}

export function resourceMetadataUrl(): string {
  return getOAuthProtectedResourceMetadataUrl(mcpResource());
}

export function authorizationServerMetadata(): OAuthMetadata {
  const origin = issuer();
  return {
    issuer: origin,
    authorization_endpoint: `${origin}/oauth/authorize`,
    token_endpoint: `${origin}/api/oauth/token`,
    revocation_endpoint: `${origin}/api/oauth/revoke`,
    registration_endpoint: `${origin}/api/oauth/register`,
    response_types_supported: ["code"],
    response_modes_supported: ["query"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["none"],
    revocation_endpoint_auth_methods_supported: ["none"],
    scopes_supported: [OAUTH.scope],
    service_documentation: `${origin}/docs`,
    client_id_metadata_document_supported: true,
    authorization_response_iss_parameter_supported: true,
  };
}

export function metadataOptions() {
  return {
    oauthMetadata: authorizationServerMetadata(),
    resourceServerUrl: mcpResource(),
    scopesSupported: [OAUTH.scope],
    resourceName: "Todoku",
    // Local development runs on http://localhost; the SDK allows that host without this flag.
  };
}

export function protectedResourceMetadata() {
  return buildOAuthProtectedResourceMetadata(metadataOptions());
}

/** Same resource, ignoring one trailing slash. */
export function isOurResource(value: string): boolean {
  const strip = (s: string) => s.replace(/#.*$/, "").replace(/\/$/, "");
  return strip(value) === strip(mcpResource().href);
}
