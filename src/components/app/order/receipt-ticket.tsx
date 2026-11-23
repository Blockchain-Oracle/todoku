/* eslint-disable @next/next/no-img-element -- small local logos */
import { ArrowUpRight, Check, Clock, RotateCcw } from "lucide-react";
import { formatUnits } from "viem";

import { formatNaira } from "@/lib/format";
import { SETTLEMENT_LABEL, orderDetail, orderLine, settlement, statusLabel } from "@/lib/order-copy";
import { cn } from "@/lib/utils";
import type { OrderView } from "@/server/orders/view";

/**
 * The receipt as a ticket: adapted from ravikatiyar162/ticket-confirmation-card (21st.dev): the cut-out notches,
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
    <div className={align === "right" ? "text-right" : undefined}>
      <p className="text-xs uppercase tracking-wide text-muted-foreground">{label}</p>
      <div className="amount mt-0.5 font-semibold">{children}</div>
    </div>
  );
}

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
  const Icon = tone === "success" ? (view.status === "refunded" || view.status === "reclaimed" ? RotateCcw : Check) : Clock;
  const when = view.deliveredAt ?? view.settledAt ?? view.paidAt;
  const paidWith =
    view.asset === "QIE" && view.qieSpentWei
      ? `${Number(formatUnits(BigInt(view.qieSpentWei), 18)).toLocaleString("en-US", { maximumFractionDigits: 3 })} ${qieSymbol}`
      : `${Number(formatUnits(BigInt(view.amountQusdc), 6)).toLocaleString("en-US", { maximumFractionDigits: 4 })} ${qusdcSymbol}`;

  return (
    <article
      className={cn(
        "relative w-full overflow-hidden rounded-3xl border border-border bg-card text-card-foreground shadow-sm",
        "animate-in fade-in-0 zoom-in-95 duration-500",
        className,
      )}
    >
      <div className="px-6 pb-2 pt-7">
        <div className="flex flex-col items-center text-center">
          <span
            className={cn(
              "grid size-14 place-items-center rounded-full animate-in zoom-in-50 delay-200 duration-500",
              tone === "success" ? "bg-success text-success-foreground" : "bg-muted text-muted-foreground",
            )}
          >
            <Icon className="size-7" />
          </span>
          <p className="mt-3 font-display text-2xl font-extrabold tracking-tight">{label}</p>
          <p className="text-sm text-muted-foreground">
            {orderLine(view)}
          </p>
        </div>

        <Tear />

        <div className="grid grid-cols-2 gap-x-4 gap-y-4">
          <Field label="Amount">{formatNaira(view.amountLocal)}</Field>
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
          <Field label={PRODUCT_LABEL[view.service.kind] ?? "Service"}>
            <span className="flex items-center gap-1.5">
              {view.service.logo ? (
                <img src={`/logos/${view.service.logo}`} alt="" className="size-5 rounded-full" />
              ) : null}
              <span className="truncate">{productValue(view)}</span>
            </span>
          </Field>
          <Field label="Paid with" align="right">
            {paidWith}
          </Field>
          {view.sale ? (
            <Field label="Sold by">
              <span className="block truncate">{view.sale.shopName}</span>
              <span className="block truncate text-xs font-normal text-muted-foreground">{view.sale.area}</span>
            </Field>
          ) : (
            <Field label="Paid by">{payerName}</Field>
          )}
          <Field label="Order ID" align="right">
            {/* The id the escrow's events carry, so anyone can match this receipt on the explorer. */}
            <span className="font-mono text-sm">
              {view.chainOrderId.slice(0, 6)}…{view.chainOrderId.slice(-4)}
            </span>
          </Field>
        </div>

        <Tear />

        <div className="flex flex-col items-center gap-2 pb-5 text-sm">
          <p className="flex items-center gap-1.5 text-muted-foreground">
            <img src="/logos/qie-mark.png" alt="" className="size-4 rounded-full" />
            Recorded on the QIE blockchain
          </p>
          <div className="flex flex-wrap justify-center gap-x-4 gap-y-1">
            {view.tx.pay ? <TxLink href={view.tx.pay} label="Payment" /> : null}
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
      className="inline-flex items-center gap-0.5 font-semibold underline-offset-4 hover:underline"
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

