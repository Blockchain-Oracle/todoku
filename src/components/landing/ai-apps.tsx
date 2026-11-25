import { clientEnv } from "@/config/env";

import { AiShowcase } from "./ai-showcase";
import { Head, Section } from "./frame";

/**
 * AI apps, on an ink stage like the hero: Todoku's MCP server inside Claude, ChatGPT, Claude Code and Codex. The
 * showcase plays a real request through each app and shows that app's own setup step. The AI prices the bill and shows
 * the card; only the payer's own wallet can pay it.
 */
export function AiApps() {
  const url = `${new URL(clientEnv.NEXT_PUBLIC_APP_URL).origin}/api/mcp`;
  return (
    <Section id="ai" ground="ink" phoneScreens={2}>
      <Head title="Ask your AI for a bill.">
        <p>Claude, ChatGPT and Codex price it, check the number and drop a Todoku card into the chat. You pay in your own wallet; the AI never touches the money.</p>
      </Head>
      <AiShowcase url={url} />
    </Section>
  );
}
