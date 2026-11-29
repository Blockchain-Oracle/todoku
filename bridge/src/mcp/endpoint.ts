import { createMcpHandler } from "@modelcontextprotocol/server";
import { connection } from "next/server";

import { timingSafeEqual } from "node:crypto";

import { clientEnv, serverEnv } from "@/config/env";
import { clientIp, rateLimit } from "@/server/rate-limit";

import { createBridgeMcpServer } from "./server";

/**
 * bridge.todokupay.xyz/mcp: Todoku Bridge's MCP server over streamable HTTP, stateless (a fresh server per request).
 * No sign-in: every tool reads, or records what the person's own wallet signed. Todoku's connector
 * (mcp.todokupay.xyz/mcp) carries these tools too, so this address is for that connector and for anyone who wants the
 * bridge alone. A browser opening it lands on the guide to adding Todoku to an AI app.
 */

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, POST, DELETE, OPTIONS",
  "access-control-allow-headers": "authorization, content-type, accept, mcp-protocol-version, mcp-session-id, mcp-method, mcp-name, last-event-id",
  "access-control-expose-headers": "mcp-session-id, mcp-protocol-version",
  "access-control-max-age": "86400",
};

function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** Requests a minute from one caller (chat apps call from shared addresses, and an open card checks every few seconds). */
const PER_MINUTE = 600;

function withCors(response: Response): Response {
  const headers = new Headers(response.headers);
  for (const [key, value] of Object.entries(CORS)) headers.set(key, value);
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

/** The guide on Todoku's MCP home (mcp.<Todoku's host>). */
function guideUrl(): string {
  const todoku = new URL(clientEnv.NEXT_PUBLIC_TODOKU_URL);
  return `${todoku.protocol}//mcp.${todoku.host}/`;
}

let warnedPeer = false;

async function handle(request: Request): Promise<Response> {
  await connection();
  if (request.method === "GET" && (request.headers.get("accept") ?? "").includes("text/html")) {
    return new Response(null, { status: 307, headers: { location: guideUrl() } });
  }
  // Todoku's connector carries these tools too: with the shared key, it names the chat app's caller behind each call,
  // so the bridge's per-visitor limits stay per visitor instead of Todoku's one server counting as everyone.
  const peer = serverEnv().MCP_PEER_KEY;
  const named = request.headers.get("x-mcp-caller");
  const trusted = Boolean(peer && named && safeEqual(request.headers.get("x-mcp-peer-key") ?? "", peer));
  // A caller named without the right key is counted by its own address; say so once, so a key mix-up is visible.
  if (named && !trusted && !warnedPeer) {
    warnedPeer = true;
    console.warn("[bridge mcp] a caller was named without a matching MCP_PEER_KEY: counting it by address");
  }
  const ip = trusted ? `todoku-${named!.slice(0, 64)}` : clientIp(request);
  const limited = rateLimit(`mcp:${ip}`, PER_MINUTE, 60_000);
  if (!limited.ok) {
    return withCors(
      Response.json({ jsonrpc: "2.0", error: { code: -32000, message: "Too many requests. Wait a minute." }, id: null }, { status: 429, headers: { "retry-after": String(limited.retryAfterSeconds) } }),
    );
  }
  const connectorUrl = `${new URL(clientEnv.NEXT_PUBLIC_APP_URL).origin}/mcp`;
  const forClaude = /claude|anthropic/i.test(request.headers.get("user-agent") ?? "");
  const handler = createMcpHandler(() => createBridgeMcpServer(ip, connectorUrl, forClaude), {
    responseMode: "json",
    onerror: (error) => console.warn("[bridge mcp]", error.message),
  });
  return withCors(await handler.fetch(request));
}

export const GET = handle;
export const POST = handle;
export const DELETE = handle;
export const OPTIONS = () => new Response(null, { status: 204, headers: CORS });
