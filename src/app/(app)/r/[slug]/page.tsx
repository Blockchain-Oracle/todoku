import { ArrowRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getAddress } from "viem";

import { OrderTimeline } from "@/components/app/order/order-timeline";
import { ReceiptTicket } from "@/components/app/order/receipt-ticket";
import { Button } from "@/components/ui/button";
import { formatLocal, shortAddress } from "@/lib/format";
import { orderTimeline, orderTitle, recipientLabel, statusLabel } from "@/lib/order-copy";
import { isTestnet, qieSymbol, qusdcSymbol } from "@/lib/network";
import { identityFor } from "@/server/identity/qie-id";
import { orderByReceiptSlug } from "@/server/orders/transition";
import { orderView } from "@/server/orders/view";

/**
 * The public receipt (C6): anyone with the link sees what was bought, for how much, whether it arrived and the
 * transactions that prove it on QIE. Never the full number, never a token or PIN.
 */

const SLUG = /^[A-Za-z0-9_-]{8,32}$/;

async function load(slug: string) {
  if (!SLUG.test(slug)) return null;
  const order = await orderByReceiptSlug(slug);
  return order ? orderView(order) : null;
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const view = await load((await params).slug);
  if (!view) return { title: "Receipt" };
  const title = `${orderTitle(view)} · ${formatLocal(view.amountLocal, view.currency)} · ${statusLabel(view.status).label}`;
  return {
    title,
    description: `Paid with QIE on Todoku. ${statusLabel(view.status).label}${recipientLabel(view) ? ` to ${recipientLabel(view)}` : ""}.`,
    robots: { index: false },
  };
}

export default async function ReceiptPage({ params }: { params: Promise<{ slug: string }> }) {
  const view = await load((await params).slug);
  if (!view) notFound();

  const identity = await identityFor(getAddress(view.payer)).catch(() => null);
  const payerName = identity?.qieName ?? shortAddress(view.payer);

  return (
    <div className="mx-auto max-w-md space-y-5 pb-8 pt-2">
      <h1 className="sr-only">{`Receipt: ${orderTitle(view)}, paid by ${payerName}`}</h1>
      <ReceiptTicket view={view} payerName={payerName} qieSymbol={qieSymbol} qusdcSymbol={qusdcSymbol} />

      <section aria-label="Updates" className="rounded-[28px] border border-border bg-card p-5">
        <h2 className="mb-4 text-sm font-semibold text-muted-foreground">Updates</h2>
        <OrderTimeline steps={orderTimeline(view)} />
      </section>

      <section className="rounded-3xl bg-wash p-5">
        <p className="font-semibold">Pay airtime, data and bills with QIE</p>
        <p className="mt-1 text-sm text-muted-foreground">
          Delivered in seconds, or your money comes back on its own.{isTestnet ? " (Test network receipt.)" : ""}
        </p>
        <Button asChild className="mt-4">
          <Link href="/app">
            Open Todoku <ArrowRight className="size-4" />
          </Link>
        </Button>
      </section>
    </div>
  );
}
