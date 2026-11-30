"use client";

import { formatLocal } from "@/lib/format";
import type { InboxView } from "@/server/inbox";

import { InboxStatus } from "./send-qie";

/** The page a bill's QR opens (`/send/<orderId>`): the bill's amount, then its address and the way to pay it. */
export function SendScreen({ initial }: { initial: InboxView }) {
  return (
    <div className="mx-auto max-w-md space-y-4 pb-6 pt-2">
      <header className="space-y-1">
        <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-muted-foreground">Pay this bill with QIE</p>
        <p className="amount font-display text-[2.5rem] font-semibold leading-none tracking-[-0.05em]">
          {formatLocal(initial.amountLocal, initial.currency)}
        </p>
      </header>
      <InboxStatus initial={initial} />
    </div>
  );
}
