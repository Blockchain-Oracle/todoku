/* eslint-disable @next/next/no-img-element -- small local logos */
import { ArrowUpRight, Check, Clock, FlaskConical, RotateCcw } from "lucide-react";
import Link from "next/link";
import { formatUnits } from "viem";

import { formatLocal } from "@/lib/format";
import { SETTLEMENT_LABEL, orderDetail, orderLine, settlement, statusLabel } from "@/lib/order-copy";
import { cn } from "@/lib/utils";
import type { OrderView } from "@/server/orders/view";

/**
 * The receipt as a ticket: the cut-out notches,
 * dashed tear lines and the pop-in status mark. The barcode is replaced by what proves the receipt: the
 * payment and settlement transactions on QIE. No hooks, so the public receipt renders it on the server.
 */

const day = new Intl.DateTimeFormat("en-NG", { day: "numeric", month: "short", year: "numeric" });
const hour = new Intl.DateTimeFormat("en-NG", { hour: "numeric", minute: "2-digit" });

function Tear() {
  return (
    <div className="relative -mx-6 my-5 flex items-center" aria-hidden>
      <span className="absolute left-0 size-6 -translate-x-1/2 rounded-full bg-background" />
      <div className="mx-5 w-full border-t-2 border-dashed border-border" />
      <span className="absolute right-0 size-6 translate-x-1/2 rounded-full bg-background" />
    </div>
  );
}

function Field({ label, children, align = "left" }: { label: string; children: React.ReactNode; align?: "left" | "right" }) {
  return (
    <div className={cn("min-w-0", align === "right" && "text-right")}>
      <p className="font-mono text-[10.5px] uppercase tracking-[0.08em] text-muted-foreground">{label}</p>
      <div className="amount mt-1 font-semibold">{children}</div>
    </div>
  );
}

const CHIP = {
  success: "bg-success text-success-foreground",
  refund: "bg-refund-surface text-refund",
} as const;

export function ReceiptTicket({
  view,
  payerName,
  qieSymbol,
  qusdcSymbol,
  className,
}: {
  view: OrderView;
  /** The payer's `.qie` name, or their short address. */
  payerName: string;
  qieSymbol: string;
  qusdcSymbol: string;
  className?: string;
}) {
  const { label, tone } = statusLabel(view.status);
  const Icon = tone === "success" ? Check : tone === "refund" ? RotateCcw : Clock;
  const when = view.deliveredAt ?? view.settledAt ?? view.paidAt;
  const paidWith =
    view.asset === "QIE" && view.qieSpentWei
      ? `${Number(formatUnits(BigInt(view.qieSpentWei), 18)).toLocaleString("en-US", { maximumFractionDigits: 3 })} ${qieSymbol}`
      : `${Number(formatUnits(BigInt(view.amountQusdc), 6)).toLocaleString("en-US", { maximumFractionDigits: 4 })} ${qusdcSymbol}`;

  return (
    <article
      className={cn(
        "relative w-full overflow-hidden rounded-[30px] border border-border bg-card text-card-foreground shadow-[0_24px_48px_-32px_rgb(22_22_23/0.35)]",
        "animate-in fade-in-0 zoom-in-95 duration-500",
        className,
      )}
    >
      <div className="px-6 pb-2 pt-6">
        {/* The outcome as a coloured chip and the amount as the headline. */}
        <div className="flex items-center justify-between gap-3">
          <span
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-semibold animate-in zoom-in-75 delay-200 duration-500",
              tone === "success" || tone === "refund" ? CHIP[tone] : "bg-muted text-muted-foreground",
            )}
          >
            <Icon className="size-4" />
            {label}
          </span>
          <span className="font-mono text-[11px] uppercase tracking-[0.08em] text-muted-foreground">Todoku receipt</span>
        </div>
        {view.testMode ? (
          <p className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-butter/70 px-2.5 py-1 font-mono text-[10px] font-medium uppercase tracking-[0.08em]">
            <FlaskConical className="size-3" /> Test mode · delivered by VTpass’s test system
          </p>
        ) : null}

        <div className="mt-6 flex items-end justify-between gap-4">
          <div className="min-w-0">
            <p className="amount font-display text-[3.1rem] font-semibold leading-none tracking-[-0.055em]">
              {formatLocal(view.amountLocal, view.currency)}
            </p>
            <p className="mt-2 text-sm text-muted-foreground">{orderLine(view)}</p>
          </div>
          {view.service.logo ? (
            <img width={48} height={48} decoding="async" src={`/logos/${view.service.logo}`} alt="" className="size-12 shrink-0 rounded-full bg-white object-contain" />
          ) : null}
        </div>

        <Tear />

        <div className="grid grid-cols-2 gap-x-4 gap-y-4">
          <Field label={PRODUCT_LABEL[view.service.kind] ?? "Service"}>
            <span className="block truncate">{productValue(view)}</span>
          </Field>
          <Field label="Paid with" align="right">
            {paidWith}
            {view.loan ? (
              <span className="block text-xs font-normal text-muted-foreground">Borrowed on QIELend</span>
            ) : null}
          </Field>
          {view.sale ? (
            <Field label="Sold by">
              <Link href={`/a/${view.sale.handle}`} className="block truncate underline decoration-border underline-offset-4 hover:decoration-foreground focus-visible:decoration-foreground">
                {view.sale.shopName}
              </Link>
              <span className="block truncate text-xs font-normal text-muted-foreground">{view.sale.area}</span>
            </Field>
          ) : view.drop ? (
            <Field label="Gift from">
              <span className="block truncate">{payerName}</span>
              <Link
                href={`/d/${view.drop.id}`}
                className="block truncate text-xs font-normal text-muted-foreground underline decoration-border underline-offset-4 hover:text-foreground focus-visible:text-foreground"
              >
                {view.drop.title}
              </Link>
            </Field>
          ) : (
            <Field label="Paid by">
              <span className="block truncate">{payerName}</span>
            </Field>
          )}
          <Field label="Date" align="right">
            {when ? (
              <>
                {day.format(new Date(when))}
                <span className="block text-xs font-normal text-muted-foreground">{hour.format(new Date(when))}</span>
              </>
            ) : (
              "—"
            )}
          </Field>
        </div>

        <Tear />

        {/* What proves the receipt: the escrow's own transactions, and the id its events carry. */}
        <div className="flex flex-col items-center gap-3 pb-5 text-sm">
          <p className="flex items-center gap-1.5 text-muted-foreground">
            <img width={16} height={16} decoding="async" src="/logos/qie-mark.png" alt="" className="size-4 rounded-full" />
            On the QIE blockchain ·{" "}
            <span className="font-mono text-xs text-foreground">
              {view.chainOrderId.slice(0, 6)}…{view.chainOrderId.slice(-4)}
            </span>
          </p>
          <div className="flex flex-wrap justify-center gap-2">
            {view.tx.pay ? <TxLink href={view.tx.pay} label="Payment" /> : null}
            {view.loan ? <TxLink href={view.loan.txUrl} label="Loan" /> : null}
            {view.tx.settle && settlement(view) ? (
              <TxLink href={view.tx.settle} label={SETTLEMENT_LABEL[settlement(view)!]} />
            ) : null}
          </div>
        </div>
      </div>
    </article>
  );
}

function TxLink({ href, label }: { href: string; label: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="hit-44 inline-flex items-center gap-1 rounded-full border border-border px-3 py-1.5 font-semibold transition-colors hover:bg-muted"
    >
      {label} <ArrowUpRight className="size-3.5" />
    </a>
  );
}

const PRODUCT_LABEL: Record<string, string> = {
  airtime: "Network",
  data: "Plan",
  electricity: "Meter",
  tv: "Bouquet",
  exam: "PINs",
};

/** "MTN", "1.5GB · 30 days", "IKEDC · Prepaid", "DStv Padi", "3 × WASSCE/GCE". */
function productValue(view: OrderView): string {
  const detail = orderDetail(view);
  switch (view.service.kind) {
    case "airtime":
      return view.service.name;
    case "electricity":
      return `${view.service.name} · ${detail}`;
    case "exam":
      return `${view.quantity ?? 1} × ${detail ?? view.service.name}`;
    default:
      return detail ?? view.service.name;
  }
}

