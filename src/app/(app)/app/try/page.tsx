import type { Metadata } from "next";

import { TrialCard } from "@/components/app/trial-card";
import { TryScreen, TrySteps } from "@/components/app/try-screen";

export const metadata: Metadata = {
  title: "Try it free",
  description: "Your first bill is on us: ₦100 of airtime paid into the escrow on QIE for you, no QIE needed. Then gift with your own QIE.",
};

export default function TryPage() {
  return (
    <div data-wide className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] lg:items-start lg:gap-10">
      <div className="min-w-0 space-y-6">
        <TrialCard />
        <TryScreen />
      </div>
      <TrySteps />
    </div>
  );
}
