import type { Metadata } from "next";

import { AgentScreen } from "@/components/app/agent/agent-screen";

export const metadata: Metadata = { title: "Sell for others" };

export default function AgentPage() {
  return <AgentScreen />;
}
