"use client";

/* eslint-disable @next/next/no-img-element -- the wallet's own icon (a data URI or AppKit's image) */
import { Wallet, X } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { SOLANA_CHAIN_ID, TRON_CHAIN_ID } from "@/engine/vm";

import type { ConnectNotice } from "./kit";
import { ChainLogo } from "./wallet-sheet";
import { connectFamily } from "./wallet-sheet-store";

/**
 * A failed Solana or Tron connect: the wallet that was picked (its own logo, the chain's badge on it, as in "Your
 * wallets"), what happened in a few words, what to do in one line, and Try again, which reopens that chain's wallet list.
 */
export function showConnectNotice(notice: ConnectNotice): void {
  toast.custom((id) => <ConnectNoticeCard id={id} notice={notice} />, { duration: 12_000 });
}

/** Stacked behind another toast (collapsed): only the card shows, as Sonner does with its own toasts. */
const BEHIND = "transition-opacity duration-300 in-data-[expanded=false]:in-data-[front=false]:opacity-0";

function ConnectNoticeCard({ id, notice }: { id: string | number; notice: ConnectNotice }) {
  return (
    <div
      role="alert"
      className="flex w-full gap-3 rounded-[20px] bg-popover p-3 pr-2.5 font-sans text-popover-foreground shadow-[0_0_0_1px_var(--border),0_18px_40px_-18px_rgb(22_22_23/0.35)] sm:w-[var(--width)]"
    >
      <span className={`relative mt-0.5 shrink-0 self-start ${BEHIND}`}>
        {notice.icon ? (
          <img src={notice.icon} alt="" width={40} height={40} className="size-10 rounded-xl bg-card object-cover ring-1 ring-border" />
        ) : (
          <span className="grid size-10 place-items-center rounded-xl bg-secondary text-muted-foreground">
            <Wallet className="size-5" />
          </span>
        )}
        <ChainLogo chainId={notice.vm === "svm" ? SOLANA_CHAIN_ID : TRON_CHAIN_ID} size={18} className="absolute -bottom-1 -right-1 ring-2 ring-popover" />
      </span>
      <div className={`min-w-0 flex-1 pt-0.5 ${BEHIND}`}>
        <p className="text-[14px] font-semibold leading-snug">{notice.title}</p>
        <p className="mt-0.5 text-[13px] leading-snug text-muted-foreground">{notice.body}</p>
        <Button
          size="sm"
          className="mt-2.5 h-8 rounded-full px-3.5 text-[13px]"
          onClick={() => {
            toast.dismiss(id);
            void connectFamily(notice.vm);
          }}
        >
          Try again
        </Button>
      </div>
      <button
        type="button"
        aria-label="Dismiss"
        className={`grid size-7 shrink-0 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground ${BEHIND}`}
        onClick={() => toast.dismiss(id)}
      >
        <X className="size-4" />
      </button>
    </div>
  );
}
