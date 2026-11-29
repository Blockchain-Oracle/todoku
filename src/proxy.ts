import { type NextRequest, NextResponse } from "next/server";

import { isMcpHost, mcpEndpoint, mcpOrigin } from "@/mcp/url";

/**
 * The MCP endpoint has one address, https://mcp.todokupay.xyz/mcp (the rest of the MCP host is routed in
 * next.config.ts). Here:
 *   - on the MCP host, a person opening /mcp in a browser lands on the guide at /;
 *   - on the main site, /mcp and the old /api/mcp don't answer: a browser goes to the MCP's home, an AI app is told
 *     the address.
 */

function wantsPage(request: NextRequest): boolean {
  return request.method === "GET" && (request.headers.get("accept") ?? "").includes("text/html");
}

export function proxy(request: NextRequest) {
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  if (isMcpHost(host)) {
    return wantsPage(request) ? NextResponse.redirect(new URL("/", request.url)) : NextResponse.next();
  }
  if (wantsPage(request)) return NextResponse.redirect(new URL("/", mcpOrigin()));
  return NextResponse.json(
    { jsonrpc: "2.0", error: { code: -32000, message: `Todoku's MCP endpoint is ${mcpEndpoint()}` }, id: null },
    { status: 404, headers: { "access-control-allow-origin": "*" } },
  );
}

export const config = { matcher: ["/mcp", "/api/mcp"] };
