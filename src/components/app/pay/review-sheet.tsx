"use client";

import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, ChevronDown, Clock, Fuel, Layers, Loader2, RotateCw, ShieldCheck, Store } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { erc20Abi } from "viem";
import { useConnection, useReadContract } from "wagmi";

import { storedRef, storedShop } from "@/components/ref-capture";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { AGENT, PAY, QUOTE } from "@/config/constants";
import { type ServiceEntry, serviceById } from "@/config/services";
import type { MeterType } from "@/lib/bills";
import { type Quote, approvalAmount, usePay } from "@/hooks/use-pay";
import { useNow } from "@/hooks/use-now";
import { useWalletSession } from "@/hooks/use-wallet-session";
import { QUOTE_EXPIRED_COPY, stepLabel } from "@/hooks/use-tx-flow";
import { formatNaira, formatToken } from "@/lib/format";
import { appChain, qieSymbol, qusdcAddress, qusdcSymbol } from "@/lib/network";
import { formatNgPhone } from "@/lib/phone";
import type { PlanView } from "@/lib/plans";
import { validityLabel } from "@/lib/plans";
import { cn } from "@/lib/utils";
import type { BulkQuoteResult } from "@/server/orders/service";

import { useBalances } from "../balances";
import { ResponsiveSheet } from "../responsive-sheet";
import { SignInCard } from "../sign-in-card";
import { OperatorLogo } from "./operator-logo";
import { useSaleMode } from "./sale-mode";

/**
 * The review sheet (Revolut "Review transfer", Refero 30b2414d: stacked cards, the fee in the totals, one button).
 * Opening it asks the server for a signed price; the price is held for a minute with a visible countdown. Pay in
 * QIE (the escrow swaps on QIEDEX) or QUSDC, with balances shown; a repeat of a recent order warns first.
 */

export interface ReviewRequest {
  service: ServiceEntry;
  /** Airtime and data: the number. */
  phone?: string;
  amountLocal?: number;
  plan?: PlanView;
  /** A gift to the Todoku demo line (C22): the server knows the number; the sheet shows only its last digits. */
  demoLine?: { last4: string };
  /** Electricity, TV and exam PINs: what the quote needs besides the service and amount. */
  bill?: BillRequest;
  /** The who-and-what card for bills ("TESTMETER1" / "Ikeja Electric prepaid · •••• 1111"). */
  who?: { title: string; subtitle: string };
  /** An agent's bulk sale (C10): every line priced and paid together; a problem points at its line. */
  bulk?: { lines: BulkLineRequest[]; onFixLine?: (index: number) => void };
}

export interface BulkLineRequest {
  serviceId: string;
  recipient: string;
  amountLocal?: number;
  planCode?: string;
  customerLabel?: string;
}

export interface BillRequest {
  /** Meter, smartcard or JAMB profile; none for WAEC PINs. */
  recipient?: string;
  meterType?: MeterType;
  subscriptionType?: "renew" | "change";
  /** Months of a bouquet or number of PINs. */
  quantity?: number;
  planCode?: string;
  /** Where VTpass texts the token or PIN. */
  contactPhone: string;
}

/** What the order goes to, in the words a repeat or in-flight warning uses. */
const RECIPIENT_WORD: Record<ServiceEntry["recipient"], string> = {
  phone: "number",
  meter: "meter",
  smartcard: "card",
  jamb_profile: "profile",
  none: "PIN",
};

class QuoteFailure extends Error {
  constructor(
    readonly code: string,
    message: string,
    /** A bulk sale's failing line (0-based). */
    readonly line: number | null = null,
  ) {
    super(message);
  }
}

interface QuoteWithClock {
  quote: Quote;
  /** Server clock minus this device's clock, in ms, so the countdown is right on phones with a wrong clock. */
  skewMs: number;
}

async function requestQuote(body: Record<string, unknown>, url = "/api/quotes"): Promise<QuoteWithClock> {
  const response = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const json = (await response.json().catch(() => null)) as {
    quote?: Quote;
    serverNow?: number;
    error?: { code: string; message: string; line?: number | null };
  } | null;
  if (!response.ok || !json?.quote) {
    throw new QuoteFailure(json?.error?.code ?? "unexpected", json?.error?.message ?? "Something went wrong", json?.error?.line ?? null);
  }
  return { quote: json.quote, skewMs: json.serverNow ? json.serverNow * 1000 - Date.now() : 0 };
}

/** The agent's note of who a sale is for, saved as the payment goes out (C10). */
function saveCustomerLabel(orderId: string, label: string): void {
  void fetch(`/api/orders/${orderId}/label`, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ label }),
    keepalive: true,
  }).catch(() => undefined);
}

export function ReviewSheet({
  request,
  onOpenChange,
}: {
  request: ReviewRequest | null;
  onOpenChange: (open: boolean) => void;
}) {
  const payment = usePay();
  return (
    <ResponsiveSheet
      open={request !== null}
      // While the wallet is asking, closing the sheet would not cancel the request; keep it open.
      onOpenChange={(open) => (open || !payment.busy ? onOpenChange(open) : undefined)}
      title="Review"
    >
      {request ? <ReviewBody request={request} payment={payment} /> : null}
    </ResponsiveSheet>
  );
}

function ReviewBody({ request, payment }: { request: ReviewRequest; payment: ReturnType<typeof usePay> }) {
  const { address } = useConnection();
  const balances = useBalances();
  const [asset, setAsset] = useState<"QIE" | "QUSDC">("QIE");
  const [confirmRepeat, setConfirmRepeat] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const now = useNow(1_000);
  // An agent selling to a walk-in customer (C10): the agent price, and a note of who it was for.
  const sale = useSaleMode();
  const [customer, setCustomer] = useState("");
  // The agent price is booked by the shop's signed-in wallet only (the server checks it too).
  const session = useWalletSession();
  const needsSignIn = (sale || Boolean(request.bulk)) && !session.loading && !session.signedIn;

  const { service, phone, plan, demoLine, bill, who, bulk } = request;
  const word = RECIPIENT_WORD[service.recipient];
  const quote = useQuery({
    queryKey: [
      "quote",
      service.id,
      demoLine ? "demo-line" : (phone ?? null),
      bill ? JSON.stringify(bill) : null,
      bulk ? JSON.stringify(bulk.lines) : null,
      request.amountLocal,
      plan?.code,
      asset,
      confirmRepeat,
      address,
      attempt,
      sale,
    ],
    queryFn: () =>
      bulk
        ? requestQuote(
            { payer: address, asset, lines: bulk.lines.map((line) => ({ ...line, confirmRepeat: confirmRepeat || undefined })) },
            "/api/quotes/bulk",
          )
        : requestQuote(
        demoLine
          ? { payer: address, demoLine: true, asset, ref: storedRef()?.code }
          : {
              payer: address,
              serviceId: service.id,
              recipient: bill ? bill.recipient : phone,
              amountLocal: request.amountLocal,
              planCode: bill?.planCode ?? plan?.code,
              meterType: bill?.meterType,
              subscriptionType: bill?.subscriptionType,
              quantity: bill?.quantity,
              contactPhone: bill?.contactPhone,
              asset,
              confirmRepeat,
              ref: storedRef()?.code,
              sale: sale || undefined,
              shop: sale ? undefined : storedShop()?.handle,
            },
      ),
    enabled: Boolean(address) && (!(sale || request.bulk) || session.signedIn),
    retry: false,
    staleTime: Number.POSITIVE_INFINITY,
    // Kept as long as the price lives, so switching QIE ↔ QUSDC and back reuses it instead of re-pricing.
    gcTime: QUOTE.ttlSeconds * 1000,
    refetchOnWindowFocus: false,
  });

  const q = quote.data?.quote;
  const skew = quote.data?.skewMs ?? 0;
  const secondsLeft = q && now > 0 ? Math.max(0, q.expiry - Math.floor((now + skew) / 1000)) : null;
  const expired =
    (secondsLeft !== null && secondsLeft <= PAY.requoteBeforeExpirySeconds) || payment.error === QUOTE_EXPIRED_COPY;

  // QUSDC needs the escrow's allowance first; that's its own step, then the price is fetched again.
  const allowance = useReadContract({
    address: qusdcAddress ?? undefined,
    abi: erc20Abi,
    functionName: "allowance",
    args: address && q ? [address, q.escrow] : undefined,
    chainId: appChain.id,
    query: { enabled: asset === "QUSDC" && Boolean(address && q && qusdcAddress) },
  });
  const needsApproval =
    asset === "QUSDC" && q !== undefined && typeof allowance.data === "bigint" && allowance.data < BigInt(q.amountQusdc);
  const failure = quote.error instanceof QuoteFailure ? quote.error : null;

  const need = q ? (asset === "QIE" ? BigInt(q.maxQieWei ?? "0") : BigInt(q.amountQusdc)) : 0n;
  const have = asset === "QIE" ? balances.qieWei : balances.qusdcMicro;
  const short = q !== undefined && !balances.isLoading && have < need;
  const noGas = asset === "QUSDC" && !balances.isLoading && balances.qieWei === 0n;
  const face = q?.amountLocal ?? request.amountLocal ?? plan?.amount ?? 0;
  const discount = q?.agent?.discountLocal ?? 0;
  const naira = Math.round((face - discount) * 100) / 100;
  // An agent price can land on kobo (₦992.50): show them rather than round the amount paid.
  const nairaText = formatNaira(naira, { kobo: !Number.isInteger(naira) });

  return (
    <div className="space-y-3 pb-2">
      {/* Who and what */}
      <section className="flex items-center gap-3 rounded-2xl bg-wash p-3">
        {bulk ? (
          <span className="grid size-11 shrink-0 place-items-center rounded-full bg-ink text-ink-foreground">
            <Layers className="size-5" />
          </span>
        ) : (
          <OperatorLogo name={service.shortName} logo={service.logo} className="size-11" />
        )}
        <div className="min-w-0 flex-1">
          <p className="amount truncate font-semibold">
            {who?.title ?? (demoLine ? "Todoku demo line" : formatNgPhone(phone ?? ""))}
          </p>
          <p className="truncate text-sm text-muted-foreground">
            {who?.subtitle ??
              (plan
                ? `${service.shortName} data · ${[plan.size, validityLabel(plan.validityDays)].filter(Boolean).join(", ") || plan.name}`
                : demoLine
                  ? `${service.name} airtime gift · •••• ${demoLine.last4}`
                  : `${service.name} airtime`)}
          </p>
        </div>
      </section>

      {/* How much */}
      <section className="rounded-2xl border border-border p-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-sm text-muted-foreground">You pay</p>
            <p className="amount font-display text-4xl font-extrabold tracking-tight">{nairaText}</p>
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
          {q?.agent ? (
            <>
              <Row label="Customer gets" value={formatNaira(face)} />
              <Row
                label="Agent price"
                value={<span className="text-success-ink">−{formatNaira(discount, { kobo: true })}</span>}
              />
            </>
          ) : (
            <Row label="Fee" value="Free" />
          )}
          {q?.viaShop ? (
            <Row
              label="Through"
              value={
                <span className="inline-flex items-center gap-1">
                  <Store className="size-3.5 text-muted-foreground" />
                  {q.viaShop.shopName}
                </span>
              }
            />
          ) : null}
          {q?.cashback ? <Row label="QIE back after delivery" value={<CashbackValue cashback={q.cashback} />} /> : null}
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

      {bulk && q && "lineDetails" in q ? <BulkLines lines={(q as BulkQuote).lineDetails} /> : null}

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
      {needsSignIn ? (
        <SignInCard compact title="Sign in to sell" body="The agent price is for your shop's wallet. One signature, no fee." />
      ) : failure?.code === "possible_duplicate" ? (
        <Notice
          tone="warning"
          icon={AlertTriangle}
          title={failure.line !== null ? `Line ${failure.line + 1}: bought already?` : "You just bought this"}
        >
          <p>
            {failure.line !== null
              ? `${failure.message}.`
              : service.recipient === "none"
                ? "You bought the same PINs in the last 24 hours."
                : `The same amount went to this ${word} in the last 24 hours.`}{" "}
            Pay again only if you meant to.
          </p>
          <Button variant="outline" size="sm" className="mt-2 bg-background" onClick={() => setConfirmRepeat(true)}>
            Pay again anyway
          </Button>
        </Notice>
      ) : failure ? (
        <Notice
          tone="danger"
          icon={AlertTriangle}
          title={
            demoLine && failure.code === "in_flight"
              ? "Your last gift is on its way"
              : `${failure.line !== null ? `Line ${failure.line + 1}: ` : ""}${failureTitle(failure.code, word)}`
          }
        >
          <p>{demoLine && failure.code === "in_flight" ? "Send another once it has arrived." : `${failure.message}.`}</p>
          {failure.line !== null && bulk?.onFixLine ? (
            <Button variant="outline" size="sm" className="mt-2 bg-background" onClick={() => bulk.onFixLine?.(failure.line!)}>
              Fix line {failure.line + 1}
            </Button>
          ) : (
            <Button variant="outline" size="sm" className="mt-2 bg-background" onClick={() => setAttempt((n) => n + 1)}>
              <RotateCw className="size-3.5" /> Try again
            </Button>
          )}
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

      {sale ? (
        <label className="block space-y-1.5 px-1">
          <span className="text-sm font-semibold">
            Customer <span className="font-normal text-muted-foreground">(only you see this)</span>
          </span>
          <Input
            value={customer}
            onChange={(event) => setCustomer(event.target.value.slice(0, AGENT.customerLabelMax))}
            placeholder="Name or note, e.g. Mama Ngozi"
            autoComplete="off"
            disabled={payment.busy}
          />
        </label>
      ) : null}

      <p className="flex items-center gap-2 px-1 text-sm text-muted-foreground">
        <ShieldCheck className="size-4 shrink-0 text-success-ink" />
        {sale
          ? "If it doesn't arrive, your money comes back on its own, so you can refund your customer."
          : "If it doesn't arrive, your money comes back on its own."}
      </p>

      {payment.error ? <p className="px-1 text-sm text-destructive">{payment.error}</p> : null}

      {expired ? (
        <Button
          size="lg"
          variant="outline"
          className="w-full"
          onClick={() => {
            payment.reset();
            setAttempt((n) => n + 1);
          }}
        >
          <RotateCw className="size-4" /> Get a new price
        </Button>
      ) : needsApproval && q ? (
        <div className="space-y-2">
          <Button
            size="lg"
            className="w-full"
            disabled={payment.busy || short || noGas}
            onClick={async () => {
              if (await payment.approve(q.escrow, BigInt(q.amountQusdc))) {
                await allowance.refetch();
                setAttempt((n) => n + 1);
              }
            }}
          >
            {payment.busy ? <Loader2 className="size-4 animate-spin" /> : null}
            {stepLabel(payment.step, `Allow ${formatToken(approvalAmount(BigInt(q.amountQusdc)), 6, 4)} ${qusdcSymbol}`)}
          </Button>
          <p className="text-center text-xs text-muted-foreground">
            Step 1 of 2: let the escrow take this order&apos;s {qusdcSymbol}. Then you pay.
          </p>
        </div>
      ) : (
        <Button
          size="lg"
          className="w-full"
          disabled={!q || payment.busy || short || noGas || Boolean(failure)}
          onClick={() => {
            if (!q) return;
            const note = customer.trim();
            void payment.pay(q, note && q.agent ? () => saveCustomerLabel(q.orderId, note) : undefined);
          }}
        >
          {payment.busy ? <Loader2 className="size-4 animate-spin" /> : null}
          {stepLabel(payment.step, `Pay ${nairaText}`)}
        </Button>
      )}
    </div>
  );
}

function failureTitle(code: string, word: string): string {
  switch (code) {
    case "in_flight":
      return `An order for this ${word} is on its way`;
    case "recipient_not_found":
      return `We couldn't find this ${word}`;
    case "cannot_vend":
      return `This ${word} can't be paid right now`;
    case "below_minimum":
      return "Below the minimum";
    case "over_daily_cap":
    case "over_order_cap":
      return "Over the limit";
    case "paused":
    case "float_low":
    case "provider_unavailable":
      return "Paused for a moment";
    case "not_configured":
      return "Payments aren't open yet";
    case "not_agent":
      return "No agent price right now";
    case "signed_out":
      return "Sign in to sell";
    default:
      return "Couldn't get a price";
  }
}

type BulkQuote = Quote & { lineDetails: BulkQuoteResult["lineDetails"] };

/** A bulk sale's lines, folded: the agent checks numbers and amounts before paying once for all of them. */
function BulkLines({ lines }: { lines: BulkQuoteResult["lineDetails"] }) {
  const [open, setOpen] = useState(lines.length <= 3);
  return (
    <section className="rounded-2xl border border-border">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex w-full items-center justify-between p-3 text-sm font-semibold"
      >
        {lines.length} {lines.length === 1 ? "line" : "lines"}
        <ChevronDown className={cn("size-4 transition-transform", open && "rotate-180")} />
      </button>
      {open ? (
        <ol className="max-h-56 divide-y divide-border overflow-y-auto border-t border-border text-sm">
          {lines.map((line, i) => {
            const service = serviceById(line.serviceId);
            return (
              <li key={line.orderId} className="flex items-center gap-2.5 px-3 py-2">
                <span className="w-5 text-xs tabular-nums text-muted-foreground">{i + 1}</span>
                <OperatorLogo name={service?.shortName ?? ""} logo={service?.logo ?? null} className="size-6" />
                <span className="min-w-0 flex-1 truncate">
                  {line.customerLabel ? `${line.customerLabel} · ` : ""}•••• {line.recipientLast4}
                  {line.planName ? <span className="text-muted-foreground"> · {line.planName}</span> : null}
                </span>
                <span className="amount font-medium">{formatNaira(line.amountLocal)}</span>
              </li>
            );
          })}
        </ol>
      ) : null}
    </section>
  );
}

/** "≈ 0.032 QIE · 2×": what comes back after delivery (C12), with the QIE ID multiplier when it's above 1×. */
function CashbackValue({ cashback }: { cashback: NonNullable<Quote["cashback"]> }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-success-ink">
      {cashback.qieWei ? `≈ ${formatToken(BigInt(cashback.qieWei), 18, 4)} ${qieSymbol}` : `${formatNaira(cashback.local)} in ${qieSymbol}`}
      {cashback.multiplier > 1 ? (
        <span className="rounded-full bg-success px-1.5 py-0.5 text-[11px] font-semibold text-success-foreground">
          {cashback.multiplier}×
        </span>
      ) : null}
    </span>
  );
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
