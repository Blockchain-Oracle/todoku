/* eslint-disable @next/next/no-img-element -- local token marks */
"use client";

import { ArrowUpRight, Check, Copy, Share2 } from "lucide-react";
import { useMemo, useState } from "react";

import { QRCode } from "@/components/ui/qr-code";
import { QIE_TOKENS } from "@/config/tokens";
import { bridgeLink } from "@/lib/bridge";
import { appChain } from "@/lib/network";
import { cn } from "@/lib/utils";

import { IdentityName } from "./identity";

/**
 * Receive: your address as a scannable code with the QIE mark in the middle, the address in groups of four so it
 * can be read aloud and checked, copy and share, and one line on the network (the rule that loses money if
 * ignored). Used by the Receive sheet and the Wallet page.
 */

/** "0xAb7f 3242 4A61 …": groups of four after 0x, so a person can compare it with what their sender shows. */
function groups(address: string): string[] {
  const body = address.slice(2);
  return ["0x" + body.slice(0, 4), ...(body.slice(4).match(/.{1,4}/g) ?? [])];
}

export function ReceivePanel({ address, layout = "stack" }: { address: `0x${string}`; layout?: "stack" | "side" }) {
  const [copied, setCopied] = useState(false);
  const parts = useMemo(() => groups(address), [address]);
  const canShare = typeof navigator !== "undefined" && typeof navigator.share === "function";

  return (
    <div className={cn("grid gap-5", layout === "side" && "sm:grid-cols-[auto_minmax(0,1fr)] sm:items-center")}>
      <div className="relative mx-auto w-fit rounded-[26px] bg-white p-3 shadow-[0_10px_30px_-18px_rgb(22_22_23/0.45)] ring-1 ring-border">
        <QRCode value={address} size={layout === "side" ? 156 : 196} errorCorrection="H" color="#161617" aria-label="QR code of your QIE address" />
        <img
          src="/logos/qie-mark.png"
          alt=""
          width={36}
          height={36}
          className="absolute left-1/2 top-1/2 size-9 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white p-1 ring-4 ring-white"
        />
      </div>

      <div className={cn("min-w-0 space-y-3", layout === "stack" && "text-center")}>
        <div className="space-y-1.5">
          <p className="font-display text-xl font-semibold tracking-[-0.03em]">
            <IdentityName address={address} />
          </p>
          <p translate="no" className={cn("flex flex-wrap gap-x-1.5 gap-y-0.5 font-mono text-[13px] leading-relaxed", layout === "stack" && "justify-center")}>
            {parts.map((g, i) => (
              <span key={i} className={i === 0 || i === parts.length - 1 ? "font-semibold text-foreground" : "text-muted-foreground"}>
                {g}
              </span>
            ))}
          </p>
        </div>
        <div className={cn("flex flex-wrap gap-2", layout === "stack" && "justify-center")}>
          <button
            type="button"
            onClick={async () => {
              await navigator.clipboard.writeText(address).catch(() => undefined);
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            }}
            className="inline-flex h-10 items-center gap-2 rounded-full bg-foreground px-4 text-sm font-semibold text-background transition-opacity hover:opacity-90"
          >
            {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
            {copied ? "Copied" : "Copy address"}
          </button>
          {canShare ? (
            <button
              type="button"
              onClick={() => void navigator.share({ title: "My QIE address", text: address }).catch(() => undefined)}
              className="inline-flex h-10 items-center gap-2 rounded-full border border-border px-4 text-sm font-semibold hover:bg-muted"
            >
              <Share2 className="size-4" /> Share
            </button>
          ) : null}
        </div>
        <p className={cn("flex items-center gap-1.5 text-[13px] text-muted-foreground", layout === "stack" && "justify-center")}>
          <span className="size-1.5 rounded-full bg-live" /> Send on {appChain.name} only
        </p>
      </div>
    </div>
  );
}

/** What lands at your address: every official QIE token, in one strip of marks. */
export function AcceptedTokens({ className }: { className?: string }) {
  return (
    <div className={cn("flex items-center gap-3", className)}>
      <span className="flex -space-x-1.5">
        {QIE_TOKENS.map((t) => (
          <img
            key={t.symbol}
            src={t.logo}
            alt={t.symbol}
            title={t.symbol}
            width={24}
            height={24}
            className="size-6 rounded-full bg-white object-contain ring-2 ring-card"
          />
        ))}
      </span>
      <span className="text-[13px] text-muted-foreground">QIE, QUSDC and every token on QIE arrive here</span>
    </div>
  );
}

/** The two ways QIE reaches you from elsewhere: another chain (lands in this wallet) or an exchange withdrawal. */
export function WaysIn({ address }: { address: `0x${string}` }) {
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      <a
        href={bridgeLink({ to: "QIE", recipient: address })}
        target="_blank"
        rel="noreferrer"
        className="flex items-center justify-between gap-3 rounded-2xl border border-border px-4 py-3 transition-colors hover:bg-muted"
      >
        <span>
          <span className="block font-semibold">From another chain</span>
          <span className="block text-xs text-muted-foreground">USDC, ETH, BNB, SOL… lands here as QIE</span>
        </span>
        <ArrowUpRight className="size-4 shrink-0" />
      </a>
      <a
        href="/app#exchanges"
        className="flex items-center justify-between gap-3 rounded-2xl border border-border px-4 py-3 transition-colors hover:bg-muted"
      >
        <span>
          <span className="block font-semibold">From an exchange</span>
          <span className="block text-xs text-muted-foreground">Withdraw QIE on the QIE network</span>
        </span>
        <ArrowUpRight className="size-4 shrink-0" />
      </a>
    </div>
  );
}
