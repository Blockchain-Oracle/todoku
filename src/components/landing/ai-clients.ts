/**
 * The AI apps the landing page shows, with their marks in /public/logos. Chat apps draw Todoku's card (an MCP App);
 * terminal apps get the same tools as text, with the pay link. Shared by the server section and the client showcase.
 */
export type AiClient =
  | { id: string; name: string; logo: string; kind: "chat"; dialog: string; where: string }
  | { id: string; name: string; logo: string; kind: "cli"; command: string; after: string };

/** `{url}` is replaced with Todoku's MCP address. */
export const AI_CLIENTS: AiClient[] = [
  {
    id: "claude",
    name: "Claude",
    logo: "/logos/claude.svg",
    kind: "chat",
    dialog: "Add custom connector",
    where: "Settings → Connectors",
  },
  {
    id: "chatgpt",
    name: "ChatGPT",
    logo: "/logos/openai.svg",
    kind: "chat",
    dialog: "New connector",
    where: "Settings → Connectors, developer mode",
  },
  {
    id: "claude-code",
    name: "Claude Code",
    logo: "/logos/claude.svg",
    kind: "cli",
    command: "claude mcp add --transport http todoku {url}",
    after: "Then /mcp to sign in with your wallet.",
  },
  {
    id: "codex",
    name: "Codex",
    logo: "/logos/openai.svg",
    kind: "cli",
    command: "codex mcp add todoku --url {url}",
    after: "It opens the wallet sign-in right away.",
  },
];
