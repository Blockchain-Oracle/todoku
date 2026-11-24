import type { Metadata } from "next";

import { AskScreen } from "@/components/app/ask-screen";

export const metadata: Metadata = { title: "Ask someone to pay" };

export default function AskPage() {
  return <AskScreen />;
}
