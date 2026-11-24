/** Small HTTP helpers shared by the OAuth routes. */

/** OAuth endpoints are called by apps from anywhere, some from a browser; nothing here rides on cookies. */
export const OPEN_CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, POST, OPTIONS",
  "access-control-allow-headers": "authorization, content-type, mcp-protocol-version",
  "access-control-max-age": "86400",
};

export const preflight = () => new Response(null, { status: 204, headers: OPEN_CORS });

export function oauthJson(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: { ...OPEN_CORS, "cache-control": "no-store", pragma: "no-cache" } });
}

export function oauthError(error: string, description?: string, status = 400): Response {
  return oauthJson(description ? { error, error_description: description } : { error }, status);
}

/** Token and revocation requests are form-encoded (some clients send JSON; accept both). */
export async function readParams(request: Request): Promise<URLSearchParams | null> {
  const type = request.headers.get("content-type") ?? "";
  try {
    if (type.includes("application/json")) {
      const body = (await request.json()) as Record<string, unknown>;
      return new URLSearchParams(Object.entries(body).map(([k, v]) => [k, String(v)]));
    }
    return new URLSearchParams(await request.text());
  } catch {
    return null;
  }
}
