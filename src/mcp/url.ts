import { clientEnv } from "@/config/env";

/**
 * Where Todoku's MCP lives: its own host, `mcp.` in front of the app's host (mcp.todokupay.xyz,
 * mcp.staging.todokupay.xyz, mcp.localhost:3010 locally). The endpoint is `/mcp`; the root is the guide.
 * Built from NEXT_PUBLIC_APP_URL only, so it is the same on the server and in the browser.
 */

export const MCP_PATH = "/mcp";
const MCP_PREFIX = "mcp.";

/** e.g. https://mcp.todokupay.xyz */
export function mcpOrigin(): string {
  const app = new URL(clientEnv.NEXT_PUBLIC_APP_URL);
  return `${app.protocol}//${MCP_PREFIX}${app.host}`;
}

/** What people paste into their AI app: https://mcp.todokupay.xyz/mcp */
export function mcpEndpoint(): string {
  return `${mcpOrigin()}${MCP_PATH}`;
}

/** The main site's origin, where everything that isn't the MCP lives. */
export function appOrigin(): string {
  return new URL(clientEnv.NEXT_PUBLIC_APP_URL).origin;
}

/** Whether a request's Host is the MCP host (port included, case ignored). */
export function isMcpHost(host: string | null | undefined): boolean {
  return Boolean(host) && host!.toLowerCase() === new URL(mcpOrigin()).host.toLowerCase();
}
