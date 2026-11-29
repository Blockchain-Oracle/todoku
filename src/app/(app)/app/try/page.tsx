import type { Metadata } from "next";

import { TrialCard } from "@/components/app/trial-card";
import { TryScreen } from "@/components/app/try-screen";

export const metadata: Metadata = {
  title: "Try it free",
  description: "Your first bill is on us: ₦100 of airtime paid into the escrow on QIE for you, no QIE needed. Then gift with your own QIE.",
};

export default function TryPage() {
  return (
    <div className="space-y-6">
      <TrialCard />
      <TryScreen />
    </div>
  );
}
