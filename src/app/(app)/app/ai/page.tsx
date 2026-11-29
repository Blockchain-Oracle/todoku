import type { Metadata } from "next";

import { AiAppsScreen } from "@/components/app/ai-apps-screen";

export const metadata: Metadata = {
  title: "AI apps",
  description: "Pay Nigerian bills by asking Claude, ChatGPT, Claude Code or Codex. Your own wallet pays; the AI never touches the money.",
};

export default function AiAppsPage() {
  return <AiAppsScreen />;
}
