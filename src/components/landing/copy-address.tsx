"use client";

import { Check, Copy } from "lucide-react";
import { useState } from "react";

/** The MCP address to paste into an AI app (S15), with one-tap copy. */
export function CopyAddress({ address }: { address: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        await navigator.clipboard.writeText(`https://${address}`).catch(() => {});
        setCopied(true);
        setTimeout(() => setCopied(false), 1600);
      }}
      className="inline-flex max-w-full items-center gap-1.5 text-left"
      aria-label="Copy Todoku's MCP address"
    >
      <span translate="no" className="truncate font-mono text-[13px] font-normal">
        {address}
      </span>
      {copied ? <Check className="size-4 shrink-0 text-success-ink" /> : <Copy className="size-4 shrink-0" />}
    </button>
  );
}
