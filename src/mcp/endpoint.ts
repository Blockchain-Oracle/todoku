import {
  type AuthInfo,
  DEFAULT_MAX_REQUEST_BODY_SIZE,
  OAuthError,
  OAuthErrorCode,
  bearerAuthChallengeResponse,
  createMcpHandler,
  readRequestBody,
  verifyBearerToken,
} from "@modelcontextprotocol/server";
import { connection } from "next/server";

import { MCP, OAUTH } from "@/config/constants";
import { mcpResource, resourceMetadataUrl } from "@/server/oauth/config";
import { tokenVerifier } from "@/server/oauth/grants";
import { GuardError, assertNotPaused } from "@/server/orders/guards";
import { clientIp, rateLimit } from "@/server/rate-limit";

import { BRIDGE_POLLS, bridgeCatalog, knownBridgeCatalog } from "./bridge";
import { createTodokuMcpServer, needsSignIn } from "./server";

/**
 * The MCP endpoint (https://mcp.todokupay.xyz/mcp, routed by src/app/mcp/route.ts; src/proxy.ts keeps it to the MCP
 * host). Todoku's MCP server over streamable HTTP, stateless (a fresh server per request). It serves the
 * current protocol and falls back to 2025-era stateless clients. No cookies or sessions are read here, so a browser
 * page can't borrow anyone's sign-in through it.
 *
 * Sign-in is lazy: anyone can list services, check numbers and make pay links. Only a personal tool (my orders,
 * saved numbers) without a token gets a 401 with the metadata URL, which makes Claude, Codex and others open Todoku's
 * sign-in page. A token only ever names a wallet; paying still needs that wallet's own signature.
 */

/**
 * Browser-based MCP clients (inspectors, web hosts) call this from other origins. That is safe here because nothing
 * rides on cookies: the only identity is a bearer token the client sends itself.
 */
const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, POST, DELETE, OPTIONS",
  "access-control-allow-headers":
    "authorization, content-type, accept, mcp-protocol-version, mcp-session-id, mcp-method, mcp-name, last-event-id",
  "access-control-expose-headers": "mcp-session-id, mcp-protocol-version, www-authenticate",
  "access-control-max-age": "86400",
};

function withCors(response: Response): Response {
  const headers = new Headers(response.headers);
  for (const [key, value] of Object.entries(CORS)) headers.set(key, value);
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

async function handle(request: Request): Promise<Response> {
  return withCors(await serve(request));
}

const CHALLENGE = () => ({ requiredScopes: [OAUTH.scope], resourceMetadataUrl: resourceMetadataUrl() });

type ToolCall = { name: string; args: unknown };

/** The tool calls in this request, read from a copy of the body (single or batched; both protocol eras). */
/** The request's tool calls, and whether anything in it reads the tool or card lists (the bridge's ride along). */
async function readCalls(request: Request): Promise<{ calls: ToolCall[]; listsSomething: boolean }> {
  if (request.method !== "POST") return { calls: [], listsSomething: true };
  const read = await readRequestBody(request.clone(), DEFAULT_MAX_REQUEST_BODY_SIZE).catch(() => null);
  if (!read || read.tooLarge) return { calls: [], listsSomething: true };
  let body: unknown;
  try {
    body = JSON.parse(read.text);
  } catch {
    return { calls: [], listsSomething: true };
  }
  const messages = (Array.isArray(body) ? body : [body]) as ({ method?: string; params?: { name?: unknown; arguments?: unknown } } | null)[];
  const calls = messages
    .filter((m) => m?.method === "tools/call" && typeof m.params?.name === "string")
    .map((m) => ({ name: m!.params!.name as string, args: m!.params!.arguments }));
  // Notifications and pings need nothing; tools/list, resources/* and initialize need the bridge's entries too.
  const listsSomething = messages.some((m) => typeof m?.method === "string" && /^(initialize|tools\/list|resources\/)/.test(m.method));
  return { calls, listsSomething };
}

function tooMany(retryAfterSeconds: number): Response {
  return Response.json(
    { jsonrpc: "2.0", error: { code: -32000, message: "Too many requests. Wait a minute." }, id: null },
    { status: 429, headers: { "retry-after": String(retryAfterSeconds) } },
  );
}

async function serve(request: Request): Promise<Response> {
  await connection();
  const ip = clientIp(request);
  // A ceiling per IP before any work at all (token lookups, reading the body).
  const ceiling = rateLimit(`mcp-ceiling:${ip}`, MCP.ipCeilingPerMinute, 60_000);
  if (!ceiling.ok) return tooMany(ceiling.retryAfterSeconds);
  const { calls, listsSomething } = await readCalls(request);

  // Who is calling? A bad or expired token is always a 401, so the app refreshes or signs in again.
  let authInfo: AuthInfo | undefined;
  const header = request.headers.get("authorization");
  if (header) {
    try {
      authInfo = await verifyBearerToken(header, { verifier: tokenVerifier, expectedResource: mcpResource(), resourceMetadataUrl: resourceMetadataUrl() });
    } catch (error) {
      return bearerAuthChallengeResponse(error, CHALLENGE());
    }
  } else if (calls.some((call) => needsSignIn(call.name, call.args))) {
    return bearerAuthChallengeResponse(new OAuthError(OAuthErrorCode.InvalidToken, "Connect Todoku with your wallet to use this tool"), CHALLENGE());
  }
  const wallet = typeof authInfo?.extra?.wallet === "string" ? authInfo.extra.wallet : null;
  const caller = wallet ? `wallet:${wallet.toLowerCase()}` : ip;
  // Status checks (an open card asks every few seconds) have their own bucket, so they never crowd out real work.
  const statusOnly = calls.length > 0 && calls.every((call) => call.name === "order_status" || BRIDGE_POLLS.has(call.name));
  const limited = statusOnly
    ? rateLimit(`mcp-status:${caller}`, MCP.statusChecksPerMinute, 60_000)
    : rateLimit(`mcp:${caller}`, wallet ? MCP.requestsPerWalletPerMinute : MCP.requestsPerMinute, 60_000);
  if (!limited.ok) return tooMany(limited.retryAfterSeconds);
  // The `surface:mcp` kill switch stops every tool at once.
  try {
    await assertNotPaused(["surface:mcp"]);
  } catch (error) {
    if (!(error instanceof GuardError)) throw error;
    return Response.json({ jsonrpc: "2.0", error: { code: -32000, message: "Todoku's agent endpoint is paused for a moment." }, id: null }, { status: 503 });
  }
  // Todoku Bridge's tools ride along (read from the bridge, kept a few minutes); without them Todoku's own still work.
  // Only a request that lists them or calls one waits for the bridge; Todoku's own calls use whatever is known now.
  const wantsBridge = listsSomething || calls.some((call) => call.name.startsWith("bridge_"));
  const bridge = wantsBridge ? await bridgeCatalog() : knownBridgeCatalog();
  const forClaude = /claude|anthropic/i.test(request.headers.get("user-agent") ?? "");
  const handler = createMcpHandler(() => createTodokuMcpServer(ip, wallet, bridge, forClaude, caller), {
    responseMode: "json",
    onerror: (error) => console.warn("[mcp]", error.message),
  });
  return handler.fetch(request, authInfo ? { authInfo } : undefined);
}

export const GET = handle;
export const POST = handle;
export const DELETE = handle;
export const OPTIONS = () => new Response(null, { status: 204, headers: CORS });
