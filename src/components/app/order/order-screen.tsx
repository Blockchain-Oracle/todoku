"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowUpRight, Check, Copy, Gift, HeartPulse, Hourglass, RotateCw, Share2, Undo2, X } from "lucide-react";
import Link from "next/link";
import { useSyncExternalStore } from "react";
import { encodeFunctionData, type Hex } from "viem";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { FormError } from "@/components/ui/form-error";
import { LOAN } from "@/config/constants";
import { useConnection } from "@/hooks/use-connection";
import { useCopy } from "@/hooks/use-copy";
import { useNow } from "@/hooks/use-now";
import { useTxFlow } from "@/hooks/use-tx-flow";
import { todokuEscrowAbi } from "@/lib/abi/escrow";
import { formatLocal, formatToken, shortAddress } from "@/lib/format";
import { qieSymbol, qusdcSymbol } from "@/lib/network";
import { orderDetail, orderTimeline, orderTitle, recipientLabel, statusLabel } from "@/lib/order-copy";
import { orderQuery } from "@/lib/query-keys";
import { cn } from "@/lib/utils";
import type { OrderView } from "@/server/orders/view";

import { useIdentity } from "../identity";
import { PILL } from "../orders/order-row";
import { OperatorLogo } from "../pay/operator-logo";
import { SaveRecipientButton } from "../saved-recipients";
import { OrderTimeline } from "./order-timeline";
import { ReceiptTicket } from "./receipt-ticket";
import { SaleCard } from "./sale-card";
import { SupportCard } from "./support-card";
import { TokenCard } from "./token-card";
import { StepStatus } from "../step-status";
import { TelegramNudge } from "../telegram-card";

/**
 * The order page (C5): follows the order every 2 seconds until nothing more will happen. In progress it shows the
 * amount and the live timeline; once finished, the receipt ticket with share and buy-again. "Delivered" is only
 * ever shown when the server says so, never optimistically.
 */

// "delivered" isn't here: it can still turn into a refund until the release lands (seconds later).
const FINISHED = new Set(["released", "refunded", "reclaimed", "delivered_after_refund"]);
const RECLAIMABLE = new Set(["held", "delivering", "needs_review", "failed"]);
const clock = new Intl.DateTimeFormat("en-NG", { hour: "numeric", minute: "2-digit" });

export function OrderScreen({ id }: { id: string }) {
  const order = useQuery(orderQuery(id));

  if (order.isPending) {
    return (
      <div className="space-y-4 pt-2">
        <Skeleton className="h-10 w-10 rounded-full" />
        <Skeleton className="h-56 w-full rounded-3xl" />
        <Skeleton className="h-40 w-full rounded-3xl" />
      </div>
    );
  }
  if (order.isError || !order.data) {
    return (
      <div className="flex flex-col items-center gap-3 py-16 text-center">
        <p className="font-display text-2xl font-semibold">Order not found</p>
        <p className="text-sm text-muted-foreground">Check the link, or start a new one from home.</p>
        <Button asChild variant="outline">
          <Link href="/app">Go home</Link>
        </Button>
      </div>
    );
  }

  const view = order.data;
  const finished = FINISHED.has(view.status);

  return (
    <div className="space-y-5 pb-4">
      <h1 className="sr-only">{`${orderTitle(view)}, ${formatLocal(view.amountLocal, view.currency)}`}</h1>
      {/* Read out each time the status moves (polled every 2 s until it settles). */}
      <p role="status" className="sr-only">
        {statusLabel(view.status).label}
      </p>
      <div className="flex items-center justify-between pt-1">
        <Button asChild variant="outline" size="icon" aria-label="Close" className="size-11 bg-card">
          <Link href={view.sale ? "/app/agent" : "/app"}>
            <X className="size-5" />
          </Link>
        </Button>
        {!view.terminal ? (
          <p className="text-xs text-muted-foreground">You can leave this page; we finish it for you.</p>
        ) : null}
      </div>

      {/* The token or PINs first: it's what the payer came back for. */}
      <TokenCard view={view} />

      {finished ? <FinishedTop view={view} /> : <ProgressTop view={view} />}

      {view.loan ? <LoanCard view={view} loan={view.loan} /> : null}

      {finished ? <TelegramNudge payer={view.payer} /> : null}

      <SaleCard view={view} />

      <section aria-label="Updates" className="rounded-[28px] border border-border bg-card p-5">
        <h2 className="mb-4 font-mono text-[11px] uppercase tracking-[0.08em] text-muted-foreground">Updates</h2>
        <OrderTimeline steps={orderTimeline(view)} />
      </section>

      {RECLAIMABLE.has(view.status) && view.reclaimableAt ? (
        <ReclaimCard view={view} onDone={() => order.refetch()} />
      ) : null}

      {view.status !== "expired" && view.paidAt ? <SupportCard view={view} /> : null}

      {view.status === "expired" ? (
        <Button asChild size="lg" className="w-full">
          <Link href={`/app/pay/${view.service.kind}`}>
            <RotateCw className="size-4" /> Try again
          </Link>
        </Button>
      ) : null}
    </div>
  );
}

function ProgressTop({ view }: { view: OrderView }) {
  const { label, tone } = statusLabel(view.status);
  return (
    <section className="flex flex-col items-center gap-2 rounded-[30px] border border-border bg-card px-5 py-8 text-center">
      <OperatorLogo name={view.service.name} logo={view.service.logo} className="size-14" />
      <p className="amount mt-1 font-display text-[3.4rem] font-semibold leading-none tracking-[-0.055em]">{formatLocal(view.amountLocal, view.currency)}</p>
      <p className="text-sm text-muted-foreground">
        {[orderTitle(view), orderDetail(view)].filter(Boolean).join(" · ")}
        {recipientLabel(view) ? ` to ${recipientLabel(view)}` : ""}
      </p>
      <span className={cn("mt-1 inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-semibold", PILL[tone])}>
        {tone === "progress" ? <span className="size-2 animate-pulse rounded-full bg-live" /> : null}
        {label}
      </span>
    </section>
  );
}

function FinishedTop({ view }: { view: OrderView }) {
  const { address } = useConnection();
  const identity = useIdentity(view.payer);
  const payerName = identity.data?.qieName ?? shortAddress(view.payer);
  // A drop claim's payer is the drop's funder: the number is the claimer's, so it never prefills or saves (C13).
  const isPayer = address?.toLowerCase() === view.payer.toLowerCase() && !view.drop;
  // "Buy again" starts with the same number for the wallet that paid (it signs in to read it); a gift starts fresh.
  const again =
    isPayer && !view.demoLine
      ? `/app/pay/${view.service.kind}?again=${view.id}${view.sale ? "&sale=1" : ""}`
      : `/app/pay/${view.service.kind}`;
  return (
    <div className="space-y-3">
      <ReceiptTicket view={view} payerName={payerName} qieSymbol={qieSymbol} qusdcSymbol={qusdcSymbol} />
      {isPayer && view.cashback ? <CashbackLine cashback={view.cashback} /> : null}
      <div className="grid grid-cols-2 gap-2">
        <ShareButton view={view} />
        <Button asChild variant="secondary" size="lg">
          <Link href={again}>
            <RotateCw className="size-4" /> Buy again
          </Link>
        </Button>
      </div>
      {isPayer && !view.demoLine && view.service.kind !== "exam" && DELIVERED.has(view.status) ? (
        <SaveRecipientButton
          orderId={view.id}
          noun={view.service.kind === "electricity" ? "meter" : view.service.kind === "tv" && view.service.id !== "ng-tv-showmax" ? "card" : "number"}
        />
      ) : null}
    </div>
  );
}

const DELIVERED = new Set(["released", "delivered_after_refund"]);

/** QIE back on this order (C12), and the way to earn more by inviting (C21 "share and earn"). */
function CashbackLine({ cashback }: { cashback: NonNullable<OrderView["cashback"]> }) {
  return (
    <div className="flex items-center gap-3 rounded-[22px] bg-mint p-3 text-sm">
      <span className="grid size-9 shrink-0 place-items-center rounded-full bg-background text-success-ink">
        <Gift className="size-4" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="font-semibold">
          +{formatToken(BigInt(cashback.amountWei), 18, 4)} {qieSymbol} back
        </p>
        <p className="text-xs text-muted-foreground">
          {cashback.status === "sent" ? "Sent to your wallet" : "On its way to your wallet"} ·{" "}
          <Link href="/app/rewards" className="font-semibold text-foreground underline-offset-4 hover:underline">
            Invite friends, earn more
          </Link>
        </p>
      </div>
      {cashback.txUrl ? (
        <a href={cashback.txUrl} target="_blank" rel="noreferrer" aria-label="See the reward on the explorer" className="hit-44 shrink-0">
          <ArrowUpRight className="size-4" />
        </a>
      ) : null}
    </div>
  );
}

/**
 * Paid with a QIE-backed loan (C11): what was borrowed, and for the wallet that owes it, where to watch the loan's
 * health and repay it on QIELend (QIELend's own app; Todoku never holds the loan).
 */
function LoanCard({ view, loan }: { view: OrderView; loan: NonNullable<OrderView["loan"]> }) {
  const { address } = useConnection();
  const isPayer = address?.toLowerCase() === view.payer.toLowerCase();
  return (
    <section aria-label="Loan" className="rounded-[24px] border border-border bg-card p-4">
      <div className="flex items-center gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element -- local logo */}
        <img width={40} height={40} decoding="async" src="/logos/qielend.png" alt="" className="size-10 shrink-0 rounded-full bg-white object-contain" />
        <div className="min-w-0 flex-1">
          <p className="font-semibold">Paid with a QIE-backed loan</p>
          <p className="amount text-sm text-muted-foreground">
            {formatToken(BigInt(loan.amountQusdc), 6, 2)} {qusdcSymbol} borrowed on QIELend
          </p>
        </div>
        <a href={loan.txUrl} target="_blank" rel="noreferrer" aria-label="See the loan on the explorer" className="hit-44 shrink-0">
          <ArrowUpRight className="size-4" />
        </a>
      </div>
      {isPayer ? (
        <div className="mt-3 grid grid-cols-2 gap-2">
          <Button asChild variant="outline" size="sm">
            <a href={`${LOAN.appUrl}/portfolio`} target="_blank" rel="noreferrer">
              <HeartPulse className="size-3.5" /> Loan health <ArrowUpRight className="size-3.5" />
            </a>
          </Button>
          <Button asChild variant="secondary" size="sm">
            <a href={`${LOAN.appUrl}/repay`} target="_blank" rel="noreferrer">
              Repay on QIELend <ArrowUpRight className="size-3.5" />
            </a>
          </Button>
        </div>
      ) : null}
    </section>
  );
}

const subscribeNothing = () => () => {};

function ShareButton({ view }: { view: OrderView }) {
  const { copy, copied } = useCopy();
  // The share sheet exists on phones and some desktops; read it only in the browser.
  const canShare = useSyncExternalStore(subscribeNothing, () => "share" in navigator, () => false);
  const share = async () => {
    const url = `${window.location.origin}/r/${view.receiptSlug}`;
    const title = `${orderTitle(view)}: ${statusLabel(view.status).label}`;
    if (canShare) {
      try {
        await navigator.share({ title, text: `${title}, ${formatLocal(view.amountLocal, view.currency)}. Paid with QIE on Todoku.`, url });
        return;
      } catch {
        // Closed the share sheet: fall through to copying the link.
      }
    }
    await copy(url, "Receipt link");
  };
  return (
    <Button size="lg" onClick={share}>
      {copied ? <Check className="size-4" /> : canShare ? <Share2 className="size-4" /> : <Copy className="size-4" />}
      {copied ? "Link copied" : "Share receipt"}
    </Button>
  );
}

/**
 * The escrow's promise, made usable (D2): after the reclaim delay the payer takes the money back with one
 * transaction, without us. Before then, the card says when that becomes possible.
 */
function ReclaimCard({ view, onDone }: { view: OrderView; onDone: () => void }) {
  const { address } = useConnection();
  const flow = useTxFlow();
  const queryClient = useQueryClient();
  const now = useNow(15_000);
  const at = new Date(view.reclaimableAt!).getTime();
  const open = now > 0 && now >= at;
  // A drop claim's payer is the drop's funder: the number is the claimer's, so it never prefills or saves (C13).
  const isPayer = address?.toLowerCase() === view.payer.toLowerCase() && !view.drop;
  const slow = view.status === "needs_review" || view.status === "failed";

  if (!open && !slow) return null;

  const reclaim = async () => {
    const data = encodeFunctionData({
      abi: todokuEscrowAbi,
      functionName: "reclaim",
      args: [view.chainOrderId as Hex],
    });
    const hash = await flow.send({ to: view.escrow as Hex, data });
    if (hash) {
      onDone();
      void queryClient.invalidateQueries({ queryKey: ["readContract"] });
    }
  };

  return (
    <section className="rounded-[28px] bg-sky p-5">
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-background text-refund">
          {open ? <Undo2 className="size-5" /> : <Hourglass className="size-5" />}
        </span>
        <div className="space-y-1">
          <p className="font-semibold">{open ? "Take your money back yourself" : "Your money is safe in the escrow"}</p>
          <p className="text-sm text-muted-foreground">
            {open
              ? "The escrow lets the wallet that paid take it back now, without waiting for us."
              : `If this isn’t settled by ${clock.format(new Date(at))}, you can take it back yourself here.`}
          </p>
        </div>
      </div>
      {open ? (
        <div className="mt-4">
          <Button className="w-full" size="lg" onClick={reclaim} disabled={!isPayer} loading={flow.busy}>
            {`Take back ${formatLocal(view.amountLocal, view.currency)}`}
          </Button>
          <StepStatus step={flow.step} className="mt-2 min-h-5 text-center text-sm text-muted-foreground" />
          {!isPayer ? (
            <p className="mt-2 text-center text-xs text-muted-foreground">Connect the wallet that paid to do this.</p>
          ) : null}
          {flow.error ? <FormError className="mt-2 text-center">{flow.error}</FormError> : null}
        </div>
      ) : null}
    </section>
  );
}
