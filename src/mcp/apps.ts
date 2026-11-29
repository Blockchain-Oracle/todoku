/**
 * The AI apps Todoku works in: how each one adds Todoku's connector, and whether it draws the Todoku cards (MCP Apps)
 * or gives the same answers as text with the links. Shared by the MCP home (mcp.todokupay.xyz) and the docs.
 * Logos are in /public/logos/ai.
 */

export type AiApp = {
  id: string;
  name: string;
  logo: string;
  shows: "card" | "text";
  /** Where the connector goes, in that app's own words. */
  how: string;
  /** A link that adds Todoku in one click. */
  add?: string;
  /** Or the one command that adds it. */
  command?: string;
};

const b64 = (value: string) => (typeof Buffer !== "undefined" ? Buffer.from(value).toString("base64") : btoa(value));

/** The Claude Code plugin: a marketplace file served next to the connector (mcp.<host>/marketplace.json). */
export const pluginMarketplace = (url: string) => `${new URL(url).origin}/marketplace.json`;

export function aiApps(url: string): AiApp[] {
  const enc = encodeURIComponent;
  return [
    {
      id: "claude",
      name: "Claude",
      logo: "/logos/ai/claude.svg",
      shows: "card",
      how: "A custom connector, on the web and the desktop app",
      add: `https://claude.ai/customize/connectors?modal=add-custom-connector&connectorName=Todoku&connectorUrl=${enc(url)}`,
    },
    {
      id: "chatgpt",
      name: "ChatGPT",
      logo: "/logos/ai/chatgpt.svg",
      shows: "card",
      how: "Settings → Apps → Create, in developer mode",
    },
    {
      id: "vscode",
      name: "VS Code",
      logo: "/logos/ai/vscode.svg",
      shows: "card",
      how: "Copilot Chat, one click",
      add: `https://vscode.dev/redirect/mcp/install?name=todoku&config=${enc(JSON.stringify({ type: "http", url }))}`,
    },
    {
      id: "cursor",
      name: "Cursor",
      logo: "/logos/ai/cursor.svg",
      shows: "card",
      how: "One click",
      add: `cursor://anysphere.cursor-deeplink/mcp/install?name=todoku&config=${enc(b64(JSON.stringify({ url })))}`,
    },
    {
      id: "goose",
      name: "Goose",
      logo: "/logos/ai/goose.svg",
      shows: "card",
      how: "Extensions → Add → Remote (Streamable HTTP), then the address",
    },
    {
      id: "claude-code",
      name: "Claude Code",
      logo: "/logos/ai/claude-code.svg",
      shows: "text",
      how: "One command, or the plugin",
      command: `claude mcp add --transport http --scope user todoku ${url}`,
    },
    {
      id: "codex",
      name: "Codex",
      logo: "/logos/ai/codex.svg",
      shows: "text",
      how: "One command",
      command: `codex mcp add todoku --url ${url}`,
    },
    {
      id: "gemini-cli",
      name: "Gemini CLI",
      logo: "/logos/ai/gemini-cli.svg",
      shows: "text",
      how: "One command",
      command: `gemini mcp add --transport http todoku ${url}`,
    },
  ];
}
