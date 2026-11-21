"use client";

import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, Clock, Fuel, Loader2, RotateCw, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { useConnection } from "wagmi";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { PAY } from "@/config/constants";
import type { ServiceEntry } from "@/config/services";
import { type Quote, usePay } from "@/hooks/use-pay";
import { useNow } from "@/hooks/use-now";
import { stepLabel } from "@/hooks/use-tx-flow";
import { formatNaira, formatToken } from "@/lib/format";
import { qieSymbol, qusdcSymbol } from "@/lib/network";
import { formatNgPhone } from "@/lib/phone";
import type { PlanView } from "@/lib/plans";
import { validityLabel } from "@/lib/plans";
import { cn } from "@/lib/utils";

import { useBalances } from "../balances";
import { ResponsiveSheet } from "../responsive-sheet";
import { OperatorLogo } from "./operator-logo";

/**
 * The review sheet (Revolut "Review transfer", Refero 30b2414d: stacked cards, the fee in the totals, one button).
 * Opening it asks the server for a signed price; the price is held for a minute with a visible countdown. Pay in
 * QIE (the escrow swaps on QIEDEX) or QUSDC, with balances shown; a repeat of a recent order warns first.
 */

export interface ReviewRequest {
  service: ServiceEntry;
  phone: string;
  amountLocal?: number;
  plan?: PlanView;
}

class QuoteFailure extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

async function requestQuote(body: Record<string, unknown>): Promise<Quote> {
  const response = await fetch("/api/quotes", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const json = (await response.json().catch(() => null)) as {
    quote?: Quote;
    error?: { code: string; message: string };
  } | null;
  if (!response.ok || !json?.quote) {
    throw new QuoteFailure(json?.error?.code ?? "unexpected", json?.error?.message ?? "Something went wrong");
  }
  return json.quote;
}

export function ReviewSheet({
  request,
  onOpenChange,
}: {
  request: ReviewRequest | null;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <ResponsiveSheet open={request !== null} onOpenChange={onOpenChange} title="Review">
      {request ? <ReviewBody request={request} /> : null}
    </ResponsiveSheet>
  );
}

function ReviewBody({ request }: { request: ReviewRequest }) {
  const { address } = useConnection();
  const balances = useBalances();
  const [asset, setAsset] = useState<"QIE" | "QUSDC">("QIE");
  const [confirmRepeat, setConfirmRepeat] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const payment = usePay();
  const now = useNow(1_000);

  const { service, phone, plan } = request;
  const quote = useQuery({
    queryKey: ["quote", service.id, phone, request.amountLocal, plan?.code, asset, confirmRepeat, address, attempt],
    queryFn: () =>
      requestQuote({
        payer: address,
        serviceId: service.id,
        recipient: phone,
        amountLocal: request.amountLocal,
        planCode: plan?.code,
        asset,
        confirmRepeat,
      }),
    enabled: Boolean(address),
    retry: false,
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: 0,
    refetchOnWindowFocus: false,
  });

  const q = quote.data;
  const secondsLeft = q && now > 0 ? Math.max(0, q.expiry - Math.floor(now / 1000)) : null;
  const expired = secondsLeft !== null && secondsLeft <= PAY.requoteBeforeExpirySeconds;
  const failure = quote.error instanceof QuoteFailure ? quote.error : null;

  const need = q ? (asset === "QIE" ? BigInt(q.maxQieWei ?? "0") : BigInt(q.amountQusdc)) : 0n;
  const have = asset === "QIE" ? balances.qieWei : balances.qusdcMicro;
  const short = q !== undefined && !balances.isLoading && have < need;
  const noGas = asset === "QUSDC" && !balances.isLoading && balances.qieWei === 0n;
  const naira = q?.amountLocal ?? request.amountLocal ?? plan?.amount ?? 0;

  return (
    <div className="space-y-3 pb-2">
      {/* Who and what */}
      <section className="flex items-center gap-3 rounded-2xl bg-wash p-3">
        <OperatorLogo name={service.shortName} logo={service.logo} className="size-11" />
        <div className="min-w-0 flex-1">
          <p className="amount truncate font-semibold">{formatNgPhone(phone)}</p>
          <p className="truncate text-sm text-muted-foreground">
            {plan
              ? `${service.shortName} data · ${[plan.size, validityLabel(plan.validityDays)].filter(Boolean).join(", ") || plan.name}`
              : `${service.name} airtime`}
          </p>
        </div>
      </section>

      {/* How much */}
      <section className="rounded-2xl border border-border p-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-sm text-muted-foreground">You pay</p>
            <p className="amount font-display text-4xl font-extrabold tracking-tight">{formatNaira(naira)}</p>
          </div>
          {secondsLeft !== null ? (
            <span
              className={cn(
                "amount mt-1 inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold",
                expired ? "bg-warning text-warning-foreground" : "bg-muted text-muted-foreground",
              )}
            >
              <Clock className="size-3.5" />
              {expired ? "Price expired" : `Price held 0:${String(secondsLeft).padStart(2, "0")}`}
            </span>
          ) : null}
        </div>
        <dl className="mt-3 space-y-1.5 text-sm">
          <Row label="Fee" value="Free" />
          {q ? (
            asset === "QIE" ? (
              <>
                <Row
                  label={`In ${qieSymbol}`}
                  value={`≈ ${formatToken(BigInt(q.expectedQieWei ?? "0"), 18, 3)} (at most ${formatToken(BigInt(q.maxQieWei ?? "0"), 18, 3)})`}
                />
                <Row
                  label="Swap"
                  value={
                    <span className="inline-flex items-center gap-1.5">
                      {/* eslint-disable-next-line @next/next/no-img-element -- local logo */}
                      <img src="/logos/qiedex.png" alt="" className="size-4 rounded-full" />
                      QIEDEX · {(q.swapCostPct ?? 0).toFixed(2)}%
                    </span>
                  }
                />
              </>
            ) : (
              <Row label={`In ${qusdcSymbol}`} value={formatToken(BigInt(q.amountQusdc), 6, 4)} />
            )
          ) : quote.isPending && address ? (
            <Skeleton className="h-5 w-2/3" />
          ) : null}
        </dl>
      </section>

      {/* Pay with */}
      <div role="radiogroup" aria-label="Pay with" className="grid grid-cols-2 gap-2">
        {(["QIE", "QUSDC"] as const).map((option) => {
          const active = asset === option;
          const balance =
            option === "QIE" ? `${formatToken(balances.qieWei, 18)} ${qieSymbol}` : `${formatToken(balances.qusdcMicro, 6)} ${qusdcSymbol}`;
          return (
            <button
              key={option}
              type="button"
              role="radio"
              aria-checked={active}
              disabled={payment.busy}
              onClick={() => {
                setAsset(option);
                payment.reset();
              }}
              className={cn(
                "flex items-center gap-2.5 rounded-2xl border p-3 text-left transition-colors",
                active ? "border-foreground" : "border-border hover:bg-muted",
              )}
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- local logo */}
              <img
                src={option === "QIE" ? "/logos/qie-mark.png" : "/logos/qusdc.png"}
                alt=""
                className="size-8 rounded-full"
              />
              <span className="min-w-0">
                <span className="block text-sm font-semibold">{option === "QIE" ? qieSymbol : qusdcSymbol}</span>
                <span className="amount block truncate text-xs text-muted-foreground">
                  {balances.isLoading ? "…" : balance}
                </span>
              </span>
            </button>
          );
        })}
      </div>

      {/* What could stop it */}
      {failure?.code === "possible_duplicate" ? (
        <Notice tone="warning" icon={AlertTriangle} title="You just bought this">
          <p>The same top-up for this number was paid a few minutes ago. Pay again only if you meant to.</p>
          <Button variant="outline" size="sm" className="mt-2 bg-background" onClick={() => setConfirmRepeat(true)}>
            Pay again anyway
          </Button>
        </Notice>
      ) : failure ? (
        <Notice tone="danger" icon={AlertTriangle} title={failureTitle(failure.code)}>
          <p>{failure.message}.</p>
          <Button variant="outline" size="sm" className="mt-2 bg-background" onClick={() => setAttempt((n) => n + 1)}>
            <RotateCw className="size-3.5" /> Try again
          </Button>
        </Notice>
      ) : short ? (
        <Notice tone="warning" icon={Fuel} title={`Not enough ${asset === "QIE" ? qieSymbol : qusdcSymbol}`}>
          <p>
            You have {asset === "QIE" ? formatToken(have, 18) : formatToken(have, 6)}; this needs{" "}
            {asset === "QIE" ? formatToken(need, 18, 3) : formatToken(need, 6, 4)}.{" "}
            <Link href="/app/get-qie" className="font-semibold underline underline-offset-4">
              Get {qieSymbol}
            </Link>
          </p>
        </Notice>
      ) : noGas ? (
        <Notice tone="warning" icon={Fuel} title={`You need a little ${qieSymbol} for the network fee`}>
          <p>
            Paying in {qusdcSymbol} still costs a tiny network fee in {qieSymbol}.{" "}
            <Link href="/app/get-qie" className="font-semibold underline underline-offset-4">
              Get {qieSymbol}
            </Link>
          </p>
        </Notice>
      ) : null}

      <p className="flex items-center gap-2 px-1 text-sm text-muted-foreground">
        <ShieldCheck className="size-4 shrink-0 text-success-ink" />
        If it doesn&apos;t arrive, your money comes back on its own.
      </p>

      {payment.error ? <p className="px-1 text-sm text-destructive">{payment.error}</p> : null}

      {expired ? (
        <Button size="lg" variant="outline" className="w-full" onClick={() => setAttempt((n) => n + 1)}>
          <RotateCw className="size-4" /> Get a new price
        </Button>
      ) : (
        <Button
          size="lg"
          className="w-full"
          disabled={!q || payment.busy || short || noGas || Boolean(failure)}
          onClick={() => q && payment.pay(q)}
        >
          {payment.busy ? <Loader2 className="size-4 animate-spin" /> : null}
          {stepLabel(payment.step, `Pay ${formatNaira(naira)}`)}
        </Button>
      )}
    </div>
  );
}

function failureTitle(code: string): string {
  switch (code) {
    case "in_flight":
      return "An order for this number is on its way";
    case "over_daily_cap":
    case "over_order_cap":
      return "Over the limit";
    case "paused":
    case "float_low":
    case "provider_unavailable":
      return "Paused for a moment";
    case "not_configured":
      return "Payments aren't open yet";
    default:
      return "Couldn't get a price";
  }
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="amount text-right font-medium">{value}</dd>
    </div>
  );
}

function Notice({
  tone,
  icon: Icon,
  title,
  children,
}: {
  tone: "warning" | "danger";
  icon: typeof AlertTriangle;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section
      role="alert"
      className={cn(
        "flex gap-3 rounded-2xl p-3 text-sm",
        tone === "warning" ? "bg-warning text-warning-foreground" : "bg-danger-surface text-destructive",
      )}
    >
      <Icon className="mt-0.5 size-4 shrink-0" />
      <div>
        <p className="font-semibold">{title}</p>
        {children}
      </div>
    </section>
  );
}
