"use client";

import { Check, Copy } from "lucide-react";
import { useState } from "react";

import { cn } from "@/lib/utils";

/** A line people copy (the connector's address, a command): the text in mono and a Copy button that says Copied. */
export function CopyText({ text, label, className }: { text: string; label: string; className?: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    await navigator.clipboard.writeText(text).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };
  return (
    <div className={cn("flex min-h-12 items-center gap-2 rounded-2xl border border-border bg-card py-1.5 pl-4 pr-1.5", className)}>
      <code className="min-w-0 flex-1 truncate font-mono text-[13.5px] text-foreground" title={text}>
        {text}
      </code>
      <button
        type="button"
        onClick={copy}
        aria-label={copied ? "Copied" : label}
        className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl bg-muted px-3 text-[13px] font-semibold text-foreground transition-colors hover:bg-border"
      >
        {copied ? <Check aria-hidden className="size-3.5" /> : <Copy aria-hidden className="size-3.5" />}
        <span aria-live="polite">{copied ? "Copied" : "Copy"}</span>
      </button>
    </div>
  );
}
