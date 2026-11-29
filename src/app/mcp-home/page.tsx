import type { Metadata } from "next";

import { McpHome } from "@/components/mcp-home/mcp-home";
import { appOrigin, mcpEndpoint, mcpOrigin } from "@/mcp/url";

import "@/components/landing/landing.css";

/**
 * The MCP's home: mcp.todokupay.xyz/ (next.config.ts rewrites the MCP host's root here; on the main host this path
 * redirects there). How to add Todoku to an AI app, what to ask, and the two cards.
 */

export const metadata: Metadata = {
  title: "Todoku in your AI app",
  description: "Pay Nigerian bills with QIE, and bridge to QIE from ten chains, from Claude, ChatGPT, Cursor, VS Code, Claude Code, Codex and Gemini CLI.",
  alternates: { canonical: `${mcpOrigin()}/` },
  openGraph: { url: `${mcpOrigin()}/`, title: "Todoku in your AI app", description: "Pay Nigerian bills with QIE, and bridge to QIE from ten chains, from your AI app." },
};

export default function McpHomePage() {
  return <McpHome appUrl={appOrigin()} mcpUrl={mcpEndpoint()} />;
}
