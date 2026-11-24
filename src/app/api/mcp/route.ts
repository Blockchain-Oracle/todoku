import { createMcpHandler } from "@modelcontextprotocol/server";
import { connection } from "next/server";

import { MCP } from "@/config/constants";
import { createTodokuMcpServer } from "@/server/mcp";
import { GuardError, assertNotPaused } from "@/server/orders/guards";
import { clientIp, rateLimit } from "@/server/rate-limit";

/**
 * /api/mcp (C17): Todoku's MCP server over streamable HTTP, stateless (a fresh server per request). It serves the
 * current protocol and falls back to 2025-era stateless clients. No cookies or sessions are read here, so a browser
 * page can't borrow anyone's sign-in through it; every tool answers from public facts or makes a pay link / unsigned
 * transaction for someone else to sign.
 */

async function handle(request: Request): Promise<Response> {
  await connection();
  const ip = clientIp(request);
  const limited = rateLimit(`mcp:${ip}`, MCP.requestsPerMinute, 60_000);
  if (!limited.ok) {
    return Response.json(
      { jsonrpc: "2.0", error: { code: -32000, message: "Too many requests. Wait a minute." }, id: null },
      { status: 429, headers: { "retry-after": String(limited.retryAfterSeconds) } },
    );
  }
  // The `surface:mcp` kill switch stops every tool at once.
  try {
    await assertNotPaused(["surface:mcp"]);
  } catch (error) {
    if (!(error instanceof GuardError)) throw error;
    return Response.json({ jsonrpc: "2.0", error: { code: -32000, message: "Todoku's agent endpoint is paused for a moment." }, id: null }, { status: 503 });
  }
  const handler = createMcpHandler(() => createTodokuMcpServer(ip), {
    responseMode: "json",
    onerror: (error) => console.warn("[mcp]", error.message),
  });
  return handler.fetch(request);
}

export const GET = handle;
export const POST = handle;
export const DELETE = handle;
