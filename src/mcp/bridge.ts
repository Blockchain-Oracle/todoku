
import { fromJsonSchema, type McpServer } from "@modelcontextprotocol/server";

import { serverEnv } from "@/config/env";

/**
 * Todoku Bridge's tools on Todoku's own connector (mcp.todokupay.xyz/mcp), so one connector both pays bills and gets
 * the QIE to pay them with. Nothing is copied: the bridge's tool list, schemas, card and answers come from its MCP
 * server (bridge.todokupay.xyz/mcp), and every call is passed through as it is. If the bridge doesn't answer, Todoku's
 * connector carries on with its own tools.
 */

type Tool = { name: string; title?: string; description?: string; inputSchema: Record<string, unknown>; annotations?: Record<string, unknown>; _meta?: Record<string, unknown> };
type Resource = { uri: string; name: string; title?: string; description?: string; mimeType?: string };
type ResourceContents = { uri: string; mimeType?: string; text?: string; _meta?: Record<string, unknown> };
export type BridgeCatalog = { tools: Tool[]; resources: Resource[] };

/** The bridge's lists change only when it deploys: kept for a few minutes, and an outage is retried after a minute. */
const CATALOG_MS = 5 * 60_000;
const OUTAGE_MS = 60_000;
/** A tool call can take a while (a quote asks several routers); reading the catalog must never hold up Todoku's own tools. */
const CALL_TIMEOUT_MS = 20_000;
const CATALOG_TIMEOUT_MS = 4_000;

let catalog: { at: number; value: BridgeCatalog | null } | null = null;
let refreshing: Promise<BridgeCatalog | null> | null = null;
const cards = new Map<string, { at: number; value: ResourceContents }>();

class BridgeError extends Error {}

/** One JSON-RPC call to the bridge's MCP server (stateless: no session to open first). `caller` is the chat app's address. */
async function rpc<T>(method: string, params: Record<string, unknown>, caller: string | null, timeoutMs = CALL_TIMEOUT_MS): Promise<T> {
  const env = serverEnv();
  const headers: Record<string, string> = {
    "content-type": "application/json",
    accept: "application/json, text/event-stream",
    "mcp-protocol-version": "2025-11-25",
    "user-agent": "todoku-mcp",
  };
  if (env.BRIDGE_MCP_KEY && caller) {
    headers["x-mcp-peer-key"] = env.BRIDGE_MCP_KEY;
    headers["x-mcp-caller"] = caller;
  }
  const response = await fetch(env.BRIDGE_MCP_URL, {
    method: "POST",
    headers,
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    signal: AbortSignal.timeout(timeoutMs),
    cache: "no-store",
    // Never follow a redirect: the shared key and the caller's address go to the bridge and nowhere else.
    redirect: "error",
  });
  const text = await response.text();
  // The answer comes as JSON or as one server-sent event, depending on what the bridge chose.
  const json = text.trimStart().startsWith("{") ? text : (text.split("\n").filter((line) => line.startsWith("data: ")).at(-1)?.slice(6) ?? "");
  const body = JSON.parse(json || "null") as { result?: T; error?: { message?: string } } | null;
  if (!body || body.error || body.result === undefined) throw new BridgeError(body?.error?.message ?? `Todoku Bridge answered ${response.status}`);
  return body.result;
}

async function refresh(): Promise<BridgeCatalog | null> {
  refreshing ??= (async () => {
    try {
      const [tools, resources] = await Promise.all([
        rpc<{ tools: Tool[] }>("tools/list", {}, null, CATALOG_TIMEOUT_MS),
        rpc<{ resources: Resource[] }>("resources/list", {}, null, CATALOG_TIMEOUT_MS),
      ]);
      catalog = { at: Date.now(), value: { tools: tools.tools, resources: resources.resources } };
    } catch (error) {
      console.warn("[mcp bridge] catalog", error instanceof Error ? error.message : error);
      catalog = { at: Date.now(), value: catalog?.value ?? null };
    } finally {
      refreshing = null;
    }
    return catalog.value;
  })();
  return refreshing;
}

/**
 * The bridge's tools and its card, or null while it's unreachable. A known catalog is served at once and refreshed
 * in the background when it's old; only the very first request waits, and never more than a few seconds.
 */
/** What's known of the bridge right now, without waiting (an old list is refreshed in the background). */
export function knownBridgeCatalog(): BridgeCatalog | null {
  if (!catalog || Date.now() - catalog.at >= (catalog.value ? CATALOG_MS : OUTAGE_MS)) void refresh();
  return catalog?.value ?? null;
}

export async function bridgeCatalog(): Promise<BridgeCatalog | null> {
  if (catalog && Date.now() - catalog.at < (catalog.value ? CATALOG_MS : OUTAGE_MS)) return catalog.value;
  if (catalog?.value) {
    void refresh();
    return catalog.value;
  }
  return refresh();
}

/** Claude's sandbox for a connector: the first 32 hex of SHA-256(connector URL) at claudemcpcontent.com. */
export async function claudeDomain(connectorUrl: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(connectorUrl));
  return `${Buffer.from(digest).toString("hex").slice(0, 32)}.claudemcpcontent.com`;
}

async function cardContents(uri: string): Promise<ResourceContents> {
  const hit = cards.get(uri);
  if (hit && Date.now() - hit.at < CATALOG_MS) return hit.value;
  const read = await rpc<{ contents: ResourceContents[] }>("resources/read", { uri }, null);
  const value = read.contents[0];
  if (!value) throw new BridgeError("Todoku Bridge sent no card");
  cards.set(uri, { at: Date.now(), value });
  return value;
}

/**
 * Register the bridge's tools and card on a Todoku MCP server. `connectorUrl` is Todoku's own (the card's sandbox in
 * Claude is named after it), `forClaude` whether Claude is the caller.
 */
export function registerBridge(server: McpServer, bridge: BridgeCatalog, { ip, connectorUrl, forClaude }: { ip: string; connectorUrl: string; forClaude: boolean }): void {
  // One bad entry from the bridge skips that entry, never Todoku's own tools.
  const safely = (what: string, register: () => void) => {
    try {
      register();
    } catch (error) {
      console.warn(`[mcp bridge] skipped ${what}`, error instanceof Error ? error.message : error);
    }
  };
  for (const resource of bridge.resources.filter((r) => r.uri.includes("bridge-card"))) safely(resource.uri, () =>
    server.registerResource(resource.name, resource.uri, { title: resource.title, description: resource.description, mimeType: resource.mimeType }, async (uri) => {
      const card = await cardContents(resource.uri);
      const ui = { ...((card._meta?.ui as Record<string, unknown> | undefined) ?? {}) };
      // The bridge named its own connector's sandbox; on this connector the card runs in Todoku's.
      delete ui.domain;
      if (forClaude) ui.domain = await claudeDomain(connectorUrl);
      return { contents: [{ uri: uri.href, mimeType: card.mimeType, text: card.text ?? "", _meta: { ...card._meta, ui } }] };
    }),
  );
  // Only the bridge's own names (bridge_…): a clash can never replace or break one of Todoku's tools.
  for (const tool of bridge.tools.filter((t) => t.name.startsWith("bridge_"))) safely(tool.name, () =>
    server.registerTool(
      tool.name,
      { title: tool.title, description: tool.description, inputSchema: fromJsonSchema(tool.inputSchema as never), annotations: tool.annotations, _meta: tool._meta },
      async (args) => {
        try {
          return await rpc<{ content: { type: "text"; text: string }[]; structuredContent?: Record<string, unknown>; isError?: boolean }>("tools/call", { name: tool.name, arguments: args }, ip);
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          console.warn(`[mcp bridge] ${tool.name}`, message);
          // The bridge's own refusal (a limit, a bad input) reads better than a generic line.
          const own = error instanceof BridgeError && !/answered \d+/.test(message);
          return { content: [{ type: "text" as const, text: own ? message : "Todoku Bridge didn't answer. Try again in a moment." }], isError: true };
        }
      },
    ),
  );
}

/** The bridge's tools an open card calls every few seconds: counted with Todoku's own status checks. */
export const BRIDGE_POLLS = new Set(["bridge_status", "bridge_view", "bridge_relay_seen", "bridge_chain"]);
