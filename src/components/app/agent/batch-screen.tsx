"use client";

import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Loader2, Printer, RotateCcw } from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { useConnection } from "@/hooks/use-connection";
import { useWalletSession } from "@/hooks/use-wallet-session";
import { formatNaira } from "@/lib/format";
import { SignedOutError, batchQuery } from "@/lib/query-keys";

import { ListSkeleton } from "../orders/orders-screen";
import { SignInCard } from "../sign-in-card";
import { ConnectPrompt, SaleRow } from "./agent-parts";

/**
 * One bulk sale (C10): one payment, a status per line, polled every 2 s until every line is final. Lines go out a
 * few seconds apart (VTpass refuses the same biller too close together), so the list fills in as they land.
 */

const DELIVERED = new Set(["delivered", "released"]);
const RETURNED = new Set(["refunded", "reclaimed"]);
const UNPAID = new Set(["quoted", "awaiting_payment", "expired"]);

export function BatchScreen({ batchId }: { batchId: string }) {
  const { address, status } = useConnection();
  const session = useWalletSession();
  const batch = useQuery(batchQuery(batchId, address, session.signedIn));
  const lines = batch.data?.lines ?? [];
  const delivered = lines.filter((l) => DELIVERED.has(l.status));
  const returned = lines.filter((l) => RETURNED.has(l.status));
  const neverPaid = lines.length > 0 && lines.every((l) => l.status === "expired");
  const waitingForPayment = !neverPaid && lines.length > 0 && lines.every((l) => UNPAID.has(l.status));
  const done = delivered.length + returned.length;
  const kept = delivered.reduce((sum, l) => sum + l.discountLocal, 0);
  const face = lines.reduce((sum, l) => sum + l.amountLocal, 0);

  return (
    <div className="space-y-4 pb-6">
      <header className="flex items-center gap-2 pt-1">
        <Link
          href="/app/agent"
          aria-label="Back"
          className="grid size-11 shrink-0 place-items-center rounded-full border border-border bg-card transition-colors hover:bg-muted print:hidden"
        >
          <ArrowLeft className="size-5" />
        </Link>
        <h1 className="font-display text-[2.1rem] font-semibold leading-none tracking-[-0.045em]">Bulk sale</h1>
      </header>

      {status !== "connected" ? (
        <ConnectPrompt title="Connect to see this sale" body="Bulk sales are private to the shop’s wallet." />
      ) : !session.loading && !session.signedIn ? (
        <SignInCard title="Sign in to see this sale" body="Bulk sales are private to the shop’s wallet." />
      ) : batch.isPending ? (
        <ListSkeleton rows={4} />
      ) : batch.error instanceof SignedOutError ? (
        <SignInCard title="Sign in to see this sale" body="Bulk sales are private to the shop’s wallet." />
      ) : batch.isError ? (
        <section className="rounded-[28px] border border-border bg-card p-5 text-sm">
          <p className="font-semibold">We couldn’t find this sale</p>
          <Link href="/app/agent" className="mt-1 inline-block font-semibold underline underline-offset-4">
            Back to your shop
          </Link>
        </section>
      ) : (
        <>
          <section className="space-y-3 rounded-[28px] bg-wash p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p role="status" className="text-sm text-muted-foreground">
                  {neverPaid
                    ? "Not paid: the price ran out before a payment arrived"
                    : waitingForPayment
                    ? "Waiting for your payment on QIE"
                    : done === lines.length
                      ? "All done"
                      : "Delivering, one number after another"}
                </p>
                <p aria-live="polite" className="amount font-display text-[2.1rem] font-semibold leading-none tracking-[-0.045em]">
                  {delivered.length} of {lines.length} delivered
                </p>
              </div>
              {done < lines.length && !neverPaid ? <Loader2 className="mt-1 size-5 animate-spin text-muted-foreground" /> : null}
            </div>
            <div
              className="relative h-2 overflow-hidden rounded-full bg-background"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={lines.length}
              aria-valuenow={done}
              aria-label="Lines finished"
            >
              {/* Refunded runs to delivered + refunded, delivered sits over its start: one bar in two colours, moved by
                  transforms only. */}
              <span
                className="absolute inset-0 bg-chart-refunded transition-transform duration-500"
                style={{ transform: `translateX(${((delivered.length + returned.length) / lines.length) * 100 - 100}%)` }}
              />
              <span
                className="absolute inset-0 bg-chart-delivered transition-transform duration-500"
                style={{ transform: `translateX(${(delivered.length / lines.length) * 100 - 100}%)` }}
              />
            </div>
            <dl className="grid grid-cols-3 gap-2 text-sm">
              <div>
                <dt className="text-xs text-muted-foreground">Face value</dt>
                <dd className="amount font-semibold">{formatNaira(face)}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">You kept</dt>
                <dd className="amount font-semibold text-success-ink">{formatNaira(kept, { kobo: !Number.isInteger(kept) })}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Refunded</dt>
                <dd className="amount font-semibold">{returned.length}</dd>
              </div>
            </dl>
            {returned.length ? (
              <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
                <RotateCcw className="size-4" /> Lines that didn’t arrive came back to your wallet.
              </p>
            ) : null}
          </section>

          <div className="grid grid-cols-2 gap-2">
            <Button asChild variant="outline" size="lg" className="rounded-2xl">
              <Link href={`/app/agent/print?ids=${lines.map((l) => l.id).join(",")}`}>
                <Printer className="size-4" /> Print all
              </Link>
            </Button>
            <Button asChild size="lg" className="rounded-2xl">
              <Link href="/app/agent/bulk">New bulk sale</Link>
            </Button>
          </div>

          <ul>
            {lines.map((line) => (
              <li key={line.id}>
                <SaleRow sale={line} />
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
