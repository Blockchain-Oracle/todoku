"use client";

import { useQuery } from "@tanstack/react-query";
import { ArrowUpRight, BadgeCheck, Clock3, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { serviceById } from "@/config/services";
import { useNow } from "@/hooks/use-now";
import { formatNaira, shortAddress } from "@/lib/format";
import { payLinkLines } from "@/lib/pay-link-copy";
import { payLinkQuery } from "@/lib/query-keys";
import { statusLabel } from "@/lib/order-copy";
import { cn } from "@/lib/utils";
import type { OrderView } from "@/server/orders/view";
import type { PayLinkView } from "@/server/pay-links";

import { OperatorLogo } from "./pay/operator-logo";
import { ReviewSheet } from "./pay/review-sheet";
import { OpenInWallet } from "./open-in-wallet";
import { SendQie } from "./pay/send-qie";
import { useReview } from "./pay/use-review";

/**
 * A pay-for-me link, as the payer sees it: who asked, their note, the bill (checked with the provider when
 * the link was made), and one Pay button. Once paid, everyone with the link sees who paid and the receipt.
 */

function hoursLeft(expiresAt: string, now: number): string {
  const hours = Math.max(0, (new Date(expiresAt).getTime() - now) / 3_600_000);
  return hours >= 24 ? `${Math.floor(hours / 24)} d left` : hours >= 1 ? `${Math.floor(hours)} h left` : "Closes soon";
}

export function PayLinkScreen({ initial }: { initial: PayLinkView }) {
  const query = useQuery(payLinkQuery(initial.id, initial));
  const view = query.data ?? initial;
  const review = useReview();
  const now = useNow(60_000);
  const service = serviceById(view.service.id);
  const { title, subtitle } = payLinkLines(view);
  const amount = formatNaira(view.amountLocal);
  const asker = view.requesterName ?? (view.requester ? shortAddress(view.requester) : null);
  // No wallet in this browser (a phone camera opened the link): send QIE to the bill's own address instead.
  const [sending, setSending] = useState(false);

  return (
    <div className="space-y-4 pb-6 pt-2">
      <header className="space-y-3">
        <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-muted-foreground">
          {asker ? `${asker} asks you to pay` : "Pay this bill"}
        </p>
        {view.note ? (
          <p className="w-fit max-w-full rounded-[22px] rounded-tl-md bg-card px-4 py-3 text-[15px] shadow-sm ring-1 ring-border">{view.note}</p>
        ) : null}
      </header>

      <section className="overflow-hidden rounded-[30px] border border-border bg-card">
        <div className="flex items-center gap-3 p-5">
          <OperatorLogo name={view.service.shortName} logo={view.service.logo} className="size-12" />
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-1.5 truncate font-semibold tracking-[-0.01em]">
              {title}
              {view.holderMasked ? <BadgeCheck className="size-4 shrink-0 text-success-ink" aria-label="Checked with the provider" /> : null}
            </p>
            <p className="amount truncate text-sm text-muted-foreground">{subtitle}</p>
          </div>
        </div>
        <div className="flex items-end justify-between gap-3 border-t border-border bg-background/60 px-5 py-5">
          <p className="amount font-display text-[3rem] font-semibold leading-none tracking-[-0.055em]">{amount}</p>
          <StatusChip view={view} now={now} />
        </div>
      </section>

      {view.status === "paid" && view.payment ? (
        <section className="flex items-center gap-3 rounded-[24px] bg-mint p-4" role="status">
          <BadgeCheck className="size-5 shrink-0 text-success-ink" />
          <p className="min-w-0 flex-1 text-sm">
            <span className="font-semibold">Paid by {view.payment.payerName ?? shortAddress(view.payment.payer)}</span>
            <span className="block text-muted-foreground">{statusLabel(view.payment.status as OrderView["status"]).label}</span>
          </p>
          <Button asChild variant="outline" size="sm" className="bg-background">
            <Link href={`/r/${view.payment.receiptSlug}`}>
              Receipt <ArrowUpRight className="size-3.5" />
            </Link>
          </Button>
        </section>
      ) : view.status === "expired" ? (
        <p className="rounded-[22px] bg-muted px-4 py-3 text-center text-sm text-muted-foreground">
          {view.cancelled ? "The person who asked cancelled this link. Nothing to pay." : "This link has expired. Ask for a new one."}
        </p>
      ) : service && sending ? (
        <SendQie bill={{ payLink: view.id }} onBack={() => setSending(false)} />
      ) : service ? (
        <div className="space-y-1">
          <Button
            size="lg"
            className="w-full"
            onClick={() => review.open({ service, amountLocal: view.amountLocal, payLink: { id: view.id }, who: { title, subtitle } })}
          >
            Pay {amount}
          </Button>
          <button
            type="button"
            onClick={() => setSending(true)}
            className="min-h-11 w-full text-center text-sm font-semibold underline-offset-4 hover:underline"
          >
            Send QIE from any wallet or an exchange
          </button>
          <OpenInWallet />
        </div>
      ) : null}

      <p className="flex items-start gap-2 px-1 text-sm text-muted-foreground">
        <ShieldCheck className="mt-0.5 size-4 shrink-0 text-success-ink" />
        Held in an escrow on QIE until it arrives. If it doesn’t, the money goes back to whoever paid.
      </p>

      <ReviewSheet request={review.request} onOpenChange={(open) => (open ? undefined : review.close())} />
    </div>
  );
}

function StatusChip({ view, now }: { view: PayLinkView; now: number }) {
  if (view.status === "paid") return null;
  return (
    <span
      className={cn(
        "mb-1 inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 font-mono text-[11px]",
        view.status === "open" ? "bg-background text-muted-foreground" : "bg-muted text-muted-foreground",
      )}
    >
      <Clock3 className="size-3" aria-hidden />
      {view.status === "open" ? (now === 0 ? "Open" : hoursLeft(view.expiresAt, now)) : view.cancelled ? "Cancelled" : "Expired"}
    </span>
  );
}
