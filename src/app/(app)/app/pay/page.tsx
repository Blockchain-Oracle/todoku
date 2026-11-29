import type { Metadata } from "next";

import { BillKinds } from "@/components/app/bill-kinds";

export const metadata: Metadata = { title: "Pay a bill" };

/** Pay a bill: one card, like a swap card. Pick what you're paying; the price is checked with the provider first. */
export default function PayPage() {
  return (
    <div className="mx-auto max-w-xl space-y-4 pb-4">
      <div>
        <h1 className="font-display text-3xl font-semibold tracking-[-0.04em]">Pay a bill</h1>
        <p className="text-sm text-muted-foreground">Held in an escrow on QIE until it arrives, or it comes back.</p>
      </div>
      <BillKinds />
    </div>
  );
}
