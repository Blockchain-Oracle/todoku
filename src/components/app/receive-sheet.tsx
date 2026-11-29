"use client";

import { ArrowUpRight, Check, Copy } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { QRCode } from "@/components/ui/qr-code";
import { useConnection } from "@/hooks/use-connection";
import { bridgeLink } from "@/lib/bridge";
import { appChain } from "@/lib/network";

import { IdentityName } from "./identity";
import { ResponsiveSheet } from "./responsive-sheet";

/**
 * Receive (S2): your own address, one tap away from anywhere (rule 7). The QR, the address and your `.qie` name; QIE
 * network only; and the two ways QIE gets here from elsewhere: another chain (Todoku Bridge, landing in THIS wallet)
 * or an exchange withdrawal.
 */
export function ReceiveSheet({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { address } = useConnection();
  const [copied, setCopied] = useState(false);
  return (
    <ResponsiveSheet open={open} onOpenChange={onOpenChange} title="Receive QIE" description="Send QIE or QUSDC on the QIE network to this address.">
      {address ? (
        <div className="space-y-4 pb-2">
          <div className="flex flex-col items-center gap-3 rounded-3xl border border-border bg-card p-5">
            <QRCode value={address} size={184} errorCorrection="M" aria-label="QR code of your QIE address" />
            <p className="text-center font-semibold">
              <IdentityName address={address} />
            </p>
            <p className="break-all text-center font-mono text-xs text-muted-foreground">{address}</p>
            <Button
              variant="outline"
              size="sm"
              onClick={async () => {
                await navigator.clipboard.writeText(address).catch(() => undefined);
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              }}
            >
              {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />} {copied ? "Copied" : "Copy address"}
            </Button>
          </div>
          <p className="rounded-2xl bg-butter/60 px-3 py-2 text-sm">
            <span className="font-semibold">{appChain.name} only</span> (chain {appChain.id}). Coins sent on another network won’t arrive here.
          </p>
          <div className="grid gap-2 sm:grid-cols-2">
            <Button asChild variant="outline" className="h-auto justify-between rounded-2xl px-4 py-3">
              <a href={bridgeLink({ to: "QIE", recipient: address })} target="_blank" rel="noreferrer">
                <span className="text-left">
                  <span className="block font-semibold">From another chain</span>
                  <span className="block text-xs font-normal text-muted-foreground">USDC, ETH, BNB… lands here as QIE</span>
                </span>
                <ArrowUpRight className="size-4" />
              </a>
            </Button>
            <Button asChild variant="outline" className="h-auto justify-between rounded-2xl px-4 py-3">
              <a href="/app/wallet#exchanges">
                <span className="text-left">
                  <span className="block font-semibold">From an exchange</span>
                  <span className="block text-xs font-normal text-muted-foreground">Withdraw QIE on the QIE network</span>
                </span>
                <ArrowUpRight className="size-4" />
              </a>
            </Button>
          </div>
        </div>
      ) : (
        <p className="pb-2 text-sm text-muted-foreground">Sign in to see your address.</p>
      )}
    </ResponsiveSheet>
  );
}
