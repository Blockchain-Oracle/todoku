import type { Metadata } from "next";

import { AskScreen } from "@/components/app/ask-screen";
import { GiftsTabs } from "@/components/app/gifts-tabs";

export const metadata: Metadata = { title: "Ask someone to pay" };

export default function AskPage() {
  return (
    <div className="space-y-4">
      <GiftsTabs active="links" />
      <AskScreen />
    </div>
  );
}
