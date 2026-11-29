"use client";

import { useConnection } from "@/hooks/use-connection";

import { AcceptedTokens, ReceivePanel, WaysIn } from "./receive-panel";
import { ResponsiveSheet } from "./responsive-sheet";

/**
 * Receive (S2): your own address, one tap away from anywhere (rule 7): the code, the address, a request for an exact
 * amount, the tokens that land here, and the two ways QIE gets here from elsewhere.
 */
export function ReceiveSheet({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { address } = useConnection();
  return (
    <ResponsiveSheet open={open} onOpenChange={onOpenChange} title="Receive" description="Anyone can send you QIE on the QIE network with this.">
      {address ? (
        <div className="space-y-5 pb-2">
          <ReceivePanel address={address} />
          <AcceptedTokens />
          <WaysIn address={address} />
        </div>
      ) : (
        <p className="pb-2 text-sm text-muted-foreground">Sign in to see your address.</p>
      )}
    </ResponsiveSheet>
  );
}
