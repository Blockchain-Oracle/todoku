import type { Metadata } from "next";

import { ServiceGrid } from "@/components/app/service-grid";

export const metadata: Metadata = { title: "Pay a bill" };

/** Pay a bill: every kind of bill, one tap each (works signed out; the gate opens at Pay). */
export default function PayPage() {
  return (
    <div className="space-y-4 pb-4">
      <h1 className="font-display text-3xl font-semibold tracking-[-0.04em]">Pay a bill</h1>
      <ServiceGrid heading={false} />
    </div>
  );
}
