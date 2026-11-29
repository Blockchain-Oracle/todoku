import type { Metadata } from "next";

import { AskScreen } from "@/components/app/ask-screen";
import { GiftsLayout } from "@/components/app/gifts-tabs";

export const metadata: Metadata = { title: "Ask someone to pay" };

export default function AskPage() {
  return (
    <GiftsLayout active="links">
      <AskScreen />
    </GiftsLayout>
  );
}
