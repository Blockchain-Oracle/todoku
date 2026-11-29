"use client";

import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, ChevronDown, FlaskConical, Fuel, Layers, Loader2, RotateCw, ShieldCheck, Store } from "lucide-react";
import Link from "next/link";
import { useState, useSyncExternalStore } from "react";
import { type Hex, erc20Abi, formatUnits } from "viem";
import { useReadContract } from "wagmi";

import { storedRef, storedShop } from "@/components/ref-capture";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { FormError } from "@/components/ui/form-error";
import { AGENT, PAY, QUOTE } from "@/config/constants";
import { COUNTRY_CURRENCY, type ServiceEntry, serviceById } from "@/config/services";
import type { MeterType } from "@/lib/bills";
import { useConnection } from "@/hooks/use-connection";
import { type Quote, approvalAmount, usePay } from "@/hooks/use-pay";
import { useNow } from "@/hooks/use-now";
import { useWalletSession } from "@/hooks/use-wallet-session";
import { QUOTE_EXPIRED_COPY } from "@/hooks/use-tx-flow";
import { formatLocal, formatNaira, formatToken } from "@/lib/format";
import { bridgeLink, shortfallUsd } from "@/lib/bridge";
import { appChain, isTestnet, qieSymbol, qusdcAddress, qusdcSymbol } from "@/lib/network";
import type { PlanView } from "@/lib/plans";
import { cn } from "@/lib/utils";
import { radioKeys } from "@/lib/radio-keys";
import type { BulkQuoteResult } from "@/server/orders/service";

import { useBalances } from "../balances";
import { ResponsiveSheet } from "../responsive-sheet";
import { SignInCard } from "../sign-in-card";
import { OperatorLogo } from "./operator-logo";
import { AskBody } from "./ask-body";
import { billLines } from "./bill-lines";
import { LoanEntry, LoanPanel } from "./loan-panel";
import { useSaleMode } from "./sale-mode";
import { StepStatus } from "../step-status";
import { SendQie, type SendQieBill } from "./send-qie";

/**
 * The review sheet: stacked cards, the fee in the totals, one button.
 * Opening it asks the server for a signed price; the price is held for a minute with a visible countdown. Pay in
 * QIE (the escrow swaps on QIEDEX) or QUSDC, with balances shown; a repeat of a recent order warns first. Holders who
 * won't sell their QIE can borrow the QUSDC on QIELend first: the loan steps replace the pay controls, then
 * the sheet comes back with QUSDC chosen and a fresh price.
 */

export interface ReviewRequest {
  service: ServiceEntry;
  /** Airtime and data: the number. */
  phone?: string;
  amountLocal?: number;
  plan?: PlanView;
  /** A gift to the Todoku demo line: the server knows the number; the sheet shows only its last digits. */
  demoLine?: { last4: string };
  /** Electricity, TV and exam PINs: what the quote needs besides the service and amount. */
  bill?: BillRequest;
  /** The who-and-what card for bills ("TESTMETER1" / "Ikeja Electric prepaid · •••• 1111"). */
  who?: { title: string; subtitle: string };
  /** An agent's bulk sale: every line priced and paid together; a problem points at its line. */
  bulk?: { lines: BulkLineRequest[]; onFixLine?: (index: number) => void };
  /** Pay-for-me: make a link for someone else to pay instead of paying. */
  ask?: boolean;
  /** Paying someone's pay-for-me link: the server knows the bill; the sheet shows what the link shows. */
  payLink?: { id: string };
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

/** The face-value line of the pay statement: what is being bought. */
const LINE_LABEL: Record<ServiceEntry["kind"], string> = {
  airtime: "Airtime",
  data: "Data",
  electricity: "Electricity",
  tv: "TV",
  exam: "PINs",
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

/** The QIELend borrow that funded this payment, recorded on the order for its receipt. */
function attachLoan(orderId: string, txHash: Hex): void {
  void fetch(`/api/orders/${orderId}/loan`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ txHash }),
    keepalive: true,
  }).catch(() => undefined);
}

/** The agent's note of who a sale is for, saved as the payment goes out. */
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
  // A loan step on its way to QIE (the loan panel has its own wallet flow): closing then would lose track of it.
  const [loanBusy, setLoanBusy] = useState(false);
  return (
    <ResponsiveSheet
      open={request !== null}
      // While the wallet is asking, closing the sheet would not cancel the request; keep it open.
      onOpenChange={(open) => (open || !(payment.busy || loanBusy) ? onOpenChange(open) : undefined)}
      title={request?.ask ? "Ask someone to pay" : "Review payment"}
    >
      {request?.ask ? (
        <AskBody request={request} />
      ) : request ? (
        <ReviewBody request={request} payment={payment} onLoanBusy={setLoanBusy} />
      ) : null}
    </ResponsiveSheet>
  );
}

const everySecond = (onChange: () => void) => {
  const id = setInterval(onChange, 1_000);
  return () => clearInterval(id);
};

/** True once a quote is within the requote margin of its expiry (by the server's clock). */
function priceRunOut(expiry: number, skewMs: number): boolean {
  return expiry - Math.floor((Date.now() + skewMs) / 1000) <= PAY.requoteBeforeExpirySeconds;
}

/** `priceRunOut`, as state: changes once, so the sheet re-renders once. */
function usePriceExpired(expiry: number | undefined, skewMs: number): boolean {
  return useSyncExternalStore(
    everySecond,
    () => expiry !== undefined && priceRunOut(expiry, skewMs),
    () => false,
  );
}

/** "Held 0:42": the only part of the sheet that ticks every second. */
function HoldCountdown({ expiry, skew, expired }: { expiry: number; skew: number; expired: boolean }) {
  const now = useNow(1_000);
  if (now === 0) return null;
  const secondsLeft = Math.max(0, expiry - Math.floor((now + skew) / 1000));
  return (
    <span
      className={cn(
        "amount inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 font-mono text-[11px]",
        expired ? "bg-warning text-warning-foreground" : "bg-background text-muted-foreground",
      )}
    >
      {expired ? null : <span aria-hidden className="size-1.5 animate-pulse rounded-full bg-live motion-reduce:animate-none" />}
      {expired ? "Price expired" : `Held 0:${String(secondsLeft).padStart(2, "0")}`}
    </span>
  );
}

function ReviewBody({
  request,
  payment,
  onLoanBusy,
}: {
  request: ReviewRequest;
  payment: ReturnType<typeof usePay>;
  onLoanBusy: (busy: boolean) => void;
}) {
  const { address } = useConnection();
  const balances = useBalances();
  const [asset, setAsset] = useState<"QIE" | "QUSDC">("QIE");
  const [confirmRepeat, setConfirmRepeat] = useState(false);
  const [attempt, setAttempt] = useState(0);
  // Borrow to pay: the amount the loan is planned for (fixed when it opens) and, once it lands, its hash.
  const [loan, setLoan] = useState<{ needQusdc: bigint; open: boolean; borrowTx: Hex | null } | null>(null);
  const loanOpen = Boolean(loan?.open);
  // An agent selling to a walk-in customer: the agent price, and a note of who it was for.
  const sale = useSaleMode();
  const [customer, setCustomer] = useState("");
  // The agent price is booked by the shop's signed-in wallet only (the server checks it too).
  const session = useWalletSession();
  const needsSignIn = (sale || Boolean(request.bulk)) && !session.loading && !session.signedIn;

  const { service, phone, plan, demoLine, bill, bulk, payLink } = request;
  const word = RECIPIENT_WORD[service.recipient];
  // Pay without the app (S4): the bill's own QIE address. Not for the demo line, shop sales or bulk sales.
  const [sendMode, setSendMode] = useState(false);
  const sendable = !demoLine && !bulk && !sale && service.provider === "vtpass";
  const sendBill: SendQieBill = payLink
    ? { payLink: payLink.id }
    : {
        serviceId: service.id,
        recipient: bill ? bill.recipient : (phone ?? undefined),
        amountLocal: request.amountLocal,
        planCode: bill?.planCode ?? plan?.code,
        meterType: bill?.meterType,
        subscriptionType: bill?.subscriptionType,
        quantity: bill?.quantity,
        contactPhone: bill?.contactPhone,
        confirmRepeat: confirmRepeat || undefined,
      };
  const quote = useQuery({
    queryKey: [
      "quote",
      service.id,
      demoLine ? "demo-line" : (phone ?? null),
      bill ? JSON.stringify(bill) : null,
      bulk ? JSON.stringify(bulk.lines) : null,
      payLink?.id ?? null,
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
          : payLink
            ? { payer: address, payLink: payLink.id, asset, ref: storedRef()?.code }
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
    enabled: Boolean(address) && (!(sale || request.bulk) || session.signedIn) && !payment.spent && !sendMode,
    retry: false,
    staleTime: Number.POSITIVE_INFINITY,
    // Kept as long as the price lives, so switching QIE ↔ QUSDC and back reuses it instead of re-pricing.
    gcTime: QUOTE.ttlSeconds * 1000,
    refetchOnWindowFocus: false,
  });

  const q = quote.data?.quote;
  const skew = quote.data?.skewMs ?? 0;
  // Re-renders only when the price crosses into expired, not every second (the countdown ticks on its own).
  const expired = usePriceExpired(q?.expiry, skew) || payment.error === QUOTE_EXPIRED_COPY;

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

  // Paying in QIE needs the price plus the network fee; paying in QUSDC needs the fee in QIE (PAY.gasReserveQieWei).
  const need = q ? (asset === "QIE" ? BigInt(q.maxQieWei ?? "0") + PAY.gasReserveQieWei : BigInt(q.amountQusdc)) : 0n;
  const have = asset === "QIE" ? balances.qieWei : balances.qusdcMicro;
  const short = q !== undefined && !balances.isLoading && have < need;
  const noGas = asset === "QUSDC" && !balances.isLoading && balances.qieWei < PAY.gasReserveQieWei;
  // Mainnet: bring the gap in through Todoku Bridge, prefilled in dollars. Testnet: the faucets on Get QIE.
  const gapUsd =
    asset === "QIE"
      ? shortfallUsd(Number(formatUnits(need - have > 0n ? need - have : 0n, 18)), balances.qieUsd)
      : shortfallUsd(Number(formatUnits(need - have > 0n ? need - have : 0n, 6)), 1);
  const getMore = isTestnet ? "/app/get-qie" : bridgeLink({ to: asset === "QIE" ? "QIE" : "QUSDC", usd: gapUsd });
  const getGas = isTestnet ? "/app/get-qie" : bridgeLink({ to: "QIE", usd: 1 });
  const face = q?.amountLocal ?? request.amountLocal ?? plan?.amount ?? 0;
  const discount = q?.agent?.discountLocal ?? 0;
  const naira = Math.round((face - discount) * 100) / 100;
  // Naira for Nigerian bills; shillings or cedis for airtime abroad.
  const currency = COUNTRY_CURRENCY[service.country];
  // An agent price can land on kobo (₦992.50): show them rather than round the amount paid.
  const nairaText = formatLocal(naira, currency, { kobo: !Number.isInteger(naira) });

  if (sendMode) {
    return (
      <div className="space-y-3 pb-2">
        <section className="flex items-center gap-3 rounded-[26px] border border-border bg-card p-4">
          <OperatorLogo name={service.shortName} logo={service.logo} className="size-11" />
          <div className="min-w-0 flex-1">
            <p className="amount truncate font-semibold tracking-[-0.01em]">{billLines(request).title}</p>
            <p className="truncate text-sm text-muted-foreground">{billLines(request).subtitle}</p>
          </div>
          <p className="amount font-display text-2xl font-semibold tracking-[-0.04em]">{nairaText}</p>
        </section>
        <SendQie bill={sendBill} onBack={() => setSendMode(false)} />
      </div>
    );
  }

  return (
    <div className="space-y-3 pb-2">
      {/* The pay statement: who and what, each
          line of the price, then what leaves the wallet, large. */}
      <section className="overflow-hidden rounded-[26px] border border-border bg-card">
        <div className="flex items-center gap-3 p-4">
          {bulk ? (
            <span className="grid size-11 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground">
              <Layers className="size-5" />
            </span>
          ) : (
            <OperatorLogo name={service.shortName} logo={service.logo} className="size-11" />
          )}
          <div className="min-w-0 flex-1">
            <p className="amount truncate font-semibold tracking-[-0.01em]">{billLines(request).title}</p>
            <p className="truncate text-sm text-muted-foreground">{billLines(request).subtitle}</p>
          </div>
          {q && !loanOpen ? <HoldCountdown expiry={q.expiry} skew={skew} expired={expired} /> : null}
        </div>

        <dl className="space-y-2 border-t border-dashed border-border px-4 py-3.5 text-sm">
          <Row label={bulk ? "Bills" : (LINE_LABEL[service.kind] ?? "Bill")} value={formatLocal(face, currency)} />
          {q?.agent ? (
            <Row
              label="Agent price"
              value={<span className="text-success-ink">−{formatNaira(discount, { kobo: true })}</span>}
            />
          ) : (
            <Row
              label="Todoku fee"
              value={
                <span>
                  {formatLocal(0, currency)}
                  {q ? (
                    <span className="text-muted-foreground"> · rate +{(q.rate.marginBps / 100).toFixed(0)}%</span>
                  ) : null}
                </span>
              }
            />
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
          {q && asset === "QIE" ? (
            <Row
              label="Swap"
              value={
                <span className="inline-flex items-center gap-1.5">
                  {/* eslint-disable-next-line @next/next/no-img-element -- local logo */}
                  <img width={16} height={16} decoding="async" src="/logos/qiedex.png" alt="" className="size-4 rounded-full bg-white" />
                  QIEDEX · {(q.swapCostPct ?? 0).toFixed(2)}%
                </span>
              }
            />
          ) : null}
          {q && asset === "QIE" && q.oracle ? (
            <Row label="QIE oracle" value={<OracleValue oracle={q.oracle} />} />
          ) : null}
          {q?.cashback ? <Row label="QIE back after delivery" value={<CashbackValue cashback={q.cashback} />} /> : null}
          {!q && quote.isPending && address ? <Skeleton className="h-5 w-2/3" /> : null}
        </dl>

        <div className="flex items-end justify-between gap-3 border-t border-border bg-background/60 px-4 py-4">
          <div>
            <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-muted-foreground">You pay</p>
            <p className="amount font-display text-[2.6rem] font-semibold leading-none tracking-[-0.05em]">{nairaText}</p>
          </div>
          {q ? (
            <p className="amount pb-1 text-right text-xs text-muted-foreground">
              {asset === "QIE" ? (
                <>
                  <span className="block text-sm font-semibold text-foreground">
                    ≈ {formatToken(BigInt(q.expectedQieWei ?? "0"), 18, 3)} {qieSymbol}
                  </span>
                  at most {formatToken(BigInt(q.maxQieWei ?? "0"), 18, 3)}
                </>
              ) : (
                <span className="block text-sm font-semibold text-foreground">
                  {formatToken(BigInt(q.amountQusdc), 6, 4)} {qusdcSymbol}
                </span>
              )}
            </p>
          ) : null}
        </div>
      </section>

      {bulk && q && "lineDetails" in q ? <BulkLines lines={(q as BulkQuote).lineDetails} /> : null}

      {loan?.open ? (
        <LoanPanel
          needQusdc={loan.needQusdc}
          onBack={() => setLoan(loan.borrowTx ? { ...loan, open: false } : null)}
          onBusyChange={onLoanBusy}
          onBorrowed={(borrowTx) => {
            // A top-up borrow replaces the first one on the receipt; "already enough" keeps the one we have.
            setLoan({ ...loan, open: false, borrowTx: borrowTx ?? loan.borrowTx });
            setAsset("QUSDC");
            payment.reset();
            // A loan takes a few signatures: if the QUSDC price ran out meanwhile, ask for a fresh one straight away.
            // A price still held (or one still loading) is kept: the server allows only two live prices per bill.
            if (q && (q.asset !== "QUSDC" || priceRunOut(q.expiry, skew))) setAttempt((n) => n + 1);
          }}
        />
      ) : (
        <>
          {/* Pay with */}
          <p className="px-1 pt-1 font-mono text-[11px] uppercase tracking-[0.08em] text-muted-foreground">Pay with</p>
          <div role="radiogroup" onKeyDown={radioKeys} aria-label="Pay with" className="grid grid-cols-2 gap-2">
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
                  tabIndex={active ? 0 : -1}
                  disabled={payment.busy}
                  onClick={() => {
                    setAsset(option);
                    payment.reset();
                  }}
                  className={cn(
                    "flex items-center gap-2.5 rounded-[20px] border p-3 text-left transition-colors",
                    active ? "border-foreground bg-card ring-1 ring-foreground" : "border-border hover:bg-muted",
                  )}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element -- local logo */}
                  <img
                    src={option === "QIE" ? "/logos/qie-mark.png" : "/logos/qusdc.png"}
                    alt=""
                    className="size-8 rounded-full bg-white object-contain"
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
          {loan?.borrowTx ? (
            <p className="flex items-center gap-2 px-1 text-sm text-success-ink">
              {/* eslint-disable-next-line @next/next/no-img-element -- local logo */}
              <img src="/logos/qielend.png" width={16} height={16} decoding="async" alt="" className="size-4 rounded-full bg-white" />
              Borrowed on QIELend. Now pay with {qusdcSymbol}.
            </p>
          ) : null}
          {/* After a borrow, offered again only if the fresh price still leaves the wallet short. */}
          {q && !needsSignIn && (!loan?.borrowTx || (asset === "QUSDC" && short)) ? (
            <LoanEntry
              needQusdc={BigInt(q.amountQusdc)}
              disabled={payment.busy}
              onOpen={() => {
                setLoan({ needQusdc: BigInt(q.amountQusdc), open: true, borrowTx: loan?.borrowTx ?? null });
                // The bill will be paid in the borrowed QUSDC: price it that way while the loan is set up.
                setAsset("QUSDC");
                payment.reset();
              }}
            />
          ) : null}

          {/* What could stop it */}
          {needsSignIn ? (
            <SignInCard compact title="Sign in to sell" body="The agent price is for your shop’s wallet. One signature, no fee." />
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
                <Link href={getMore} target={isTestnet ? undefined : "_blank"} className="font-semibold underline underline-offset-4">
                  {isTestnet ? `Get ${qieSymbol}` : `Bridge ${asset === "QIE" ? qieSymbol : qusdcSymbol} in`}
                </Link>
              </p>
            </Notice>
          ) : noGas ? (
            <Notice tone="warning" icon={Fuel} title={`You need a little ${qieSymbol} for the network fee`}>
              <p>
                Paying in {qusdcSymbol} still costs a tiny network fee in {qieSymbol}.{" "}
                <Link href={getGas} target={isTestnet ? undefined : "_blank"} className="font-semibold underline underline-offset-4">
                  {isTestnet ? `Get ${qieSymbol}` : `Bridge ${qieSymbol} in`}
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
                placeholder="A name or a note"
                autoComplete="off"
                disabled={payment.busy}
              />
            </label>
          ) : null}

          {q?.testMode ? (
            <p className="flex items-start gap-2 rounded-2xl bg-butter/60 px-3 py-2.5 text-sm">
              <FlaskConical className="mt-0.5 size-4 shrink-0" />
              <span>
                <span className="font-semibold">Test mode.</span> VTpass’s test system delivers this bill. Your{" "}
                {asset === "QIE" ? qieSymbol : qusdcSymbol} and the escrow are real, on QIE mainnet.
              </span>
            </p>
          ) : null}

          <p className="flex items-start gap-2 px-1 text-sm text-muted-foreground">
            <ShieldCheck className="mt-0.5 size-4 shrink-0 text-success-ink" />
            <span>
              Held in the escrow on QIE until it arrives.{" "}
              {sale
                ? `If it doesn’t, it comes back to your wallet by itself, as ${qusdcSymbol}, so you can refund your customer.`
                : `If it doesn’t, it comes back to your wallet by itself, as ${qusdcSymbol}. If it’s ever stuck, you can take it back yourself after 24 hours.`}
            </span>
          </p>

          {payment.error ? <FormError className="px-1">{payment.error}</FormError> : null}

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
                    // Re-price only if the approval outlasted the price: a third live price for the bill is refused.
                    if (priceRunOut(q.expiry, skew)) setAttempt((n) => n + 1);
                  }
                }}
              >
                {payment.busy ? <Loader2 className="size-4 animate-spin" /> : null}
                {`Allow ${formatToken(approvalAmount(BigInt(q.amountQusdc)), 6, 4)} ${qusdcSymbol}`}
              </Button>
              <StepStatus step={payment.step} />
              <p className="text-center text-xs text-muted-foreground">
                Step 1 of 2: let the escrow take this order’s {qusdcSymbol}. Then you pay.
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
                const borrowTx = asset === "QUSDC" ? loan?.borrowTx : null;
                void payment.pay(q, () => {
                  if (note && q.agent) saveCustomerLabel(q.orderId, note);
                  if (borrowTx) attachLoan(q.orderId, borrowTx);
                });
              }}
            >
              {payment.busy ? <Loader2 className="size-4 animate-spin" /> : null}
              {`Pay ${nairaText}`}
            </Button>
          )}
          {!needsApproval || !q ? <StepStatus step={payment.step} /> : null}
        </>
      )}

      {sendable && !payment.busy && !payment.spent ? (
        <button
          type="button"
          onClick={() => setSendMode(true)}
          className="min-h-11 w-full text-center text-sm font-semibold underline-offset-4 hover:underline"
        >
          Pay from another wallet or an exchange
        </button>
      ) : null}
    </div>
  );
}

function failureTitle(code: string, word: string): string {
  switch (code) {
    case "in_flight":
      return `An order for this ${word} is on its way`;
    case "recipient_not_found":
      return `We couldn’t find this ${word}`;
    case "cannot_vend":
      return `This ${word} can’t be paid right now`;
    case "below_minimum":
      return "Below the minimum";
    case "over_daily_cap":
    case "over_order_cap":
      return "Over the limit";
    case "paused":
    case "float_low":
    case "provider_unavailable":
      return "Paused for a moment";
    case "price_moved":
      return "QIE’s price is moving";
    case "not_configured":
      return "This service isn’t open yet";
    case "not_agent":
      return "No agent price right now";
    case "signed_out":
      return "Sign in to sell";
    case "link_closed":
      return "This pay link is closed";
    default:
      return "Couldn’t get a price";
  }
}

type BulkQuote = Quote & { lineDetails: BulkQuoteResult["lineDetails"] };

/** A bulk sale's lines, folded: the agent checks numbers and amounts before paying once for all of them. */
function BulkLines({ lines }: { lines: BulkQuoteResult["lineDetails"] }) {
  const [open, setOpen] = useState(lines.length <= 3);
  return (
    <section className="rounded-[20px] border border-border bg-card">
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

/** "≈ 0.032 QIE · 2×": what comes back after delivery, with the QIE ID multiplier when it's above 1×. */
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

/** QIE's oracle beside the QIEDEX price: "$0.1697 · 28 h ago" (proof the price was checked, R17). */
function OracleValue({ oracle }: { oracle: NonNullable<Quote["oracle"]> }) {
  const now = useNow(60_000);
  const hours = Math.max(0, Math.round((now - new Date(oracle.updatedAt).getTime()) / 3_600_000));
  return (
    <span className="inline-flex items-center gap-1.5">
      ${oracle.usdPerQie.toFixed(4)}
      <span className="text-muted-foreground">· {hours < 1 ? "just now" : `${hours} h ago`}</span>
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
        "flex gap-3 rounded-[20px] p-3.5 text-sm",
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
