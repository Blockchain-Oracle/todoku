"use client";

import { useQuery } from "@tanstack/react-query";
import { type ReactNode, useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { LIMITS, PAY, QUOTE } from "@/config/constants";
import type { ServiceEntry } from "@/config/services";
import { useAskMode } from "@/hooks/use-ask-mode";
import { useIsDesktop } from "@/hooks/use-media-query";
import { formatNaira } from "@/lib/format";
import { qieSymbol } from "@/lib/network";
import { pricesQuery } from "@/lib/query-keys";
import { cn } from "@/lib/utils";

import { Keypad, applyKey } from "./keypad";

/**
 * A free naira amount (Fuse's amount screen, Refero 858e208b): airtime and electricity. The amount large, what it
 * is in QIE under it, quick amounts, then the number pad on phones or a plain field on desktop.
 */

/** The largest naira amount one order can carry at today's rate (the order cap is in QUSDC). */
export function maxNairaPerOrder(ngnPerUsd: number): number {
  const effective = ngnPerUsd * (1 - QUOTE.rateMarginBps / 10_000);
  return Math.floor((LIMITS.maxOrderQusdc * effective) / 100) * 100;
}

export function AmountStep({
  service,
  recipient,
  amount,
  onAmount,
  onReview,
  presets = PAY.airtimePresetsNgn,
  min: minOverride,
  minCopy,
  hint = "Airtime goes straight to the number",
  note,
}: {
  service: ServiceEntry;
  /** Who it's for, usually a RecipientLine with a Change link. */
  recipient: ReactNode;
  amount: string;
  onAmount: (amount: string) => void;
  onReview: () => void;
  presets?: readonly number[];
  /** The smallest amount, when the account sets one (a meter's minimum purchase). */
  min?: number;
  /** What to say when the amount is under `min`. */
  minCopy?: string;
  /** Under the amount when nothing is wrong and no price is known yet. */
  hint?: string;
  /** Anything the payer should know before paying (debt on the meter, what's owed). */
  note?: ReactNode;
}) {
  const desktop = useIsDesktop();
  // Asking someone else to pay (C16): the next screen makes a link, not a payment.
  const ask = useAskMode();
  const prices = useQuery(pricesQuery());
  const field = useRef<HTMLInputElement>(null);
  // Set when Review is pressed with no amount: the pill under the amount says what to do.
  const [asked, setAsked] = useState(false);
  useEffect(() => {
    if (desktop) field.current?.focus();
  }, [desktop]);
  const value = Number(amount || "0");
  const min = Math.max(minOverride ?? 0, service.minLocal ?? 1);
  const max = prices.data ? maxNairaPerOrder(prices.data.ngnPerUsd) : null;
  const qie =
    prices.data && value > 0 ? value / prices.data.ngnPerUsd / prices.data.qieUsd : null;

  const problem =
    value > 0 && value < min
      ? (minCopy ?? `The smallest ${service.shortName} ${service.kind === "airtime" ? "top-up" : "payment"} is ${formatNaira(min)}`)
      : max !== null && value > max
        ? `Up to ${formatNaira(max)} in one order`
        : asked && value === 0
          ? `Enter an amount, from ${formatNaira(min)}`
          : null;

  const review = () => {
    if (value < min || problem) {
      setAsked(true);
      field.current?.focus();
      return;
    }
    onReview();
  };

  return (
    <form
      noValidate
      className="flex flex-1 flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        review();
      }}
    >
      {recipient}

      <div className="flex flex-col items-center gap-1 py-4 text-center">
        {desktop ? (
          <label className="flex items-baseline justify-center font-display font-semibold tracking-[-0.05em]">
            <span className="text-4xl text-second">₦</span>
            <input
              ref={field}
              name="amount"
              inputMode="numeric"
              autoComplete="off"
              enterKeyHint="done"
              aria-label="Amount in naira"
              aria-invalid={Boolean(problem) || undefined}
              aria-describedby="amount-note"
              value={amount}
              onChange={(e) => {
                onAmount(e.target.value.replace(/\D/g, "").replace(/^0+/, "").slice(0, 6));
                setAsked(false);
              }}
              placeholder="0"
              className="amount min-w-[1.5ch] max-w-[7ch] bg-transparent text-7xl outline-none [field-sizing:content] placeholder:text-muted-foreground/30 focus-visible:underline focus-visible:decoration-2 focus-visible:underline-offset-8"
            />
          </label>
        ) : (
          <p aria-live="polite" className="amount font-display text-[4.25rem] font-semibold leading-none tracking-[-0.055em]">
            <span className="mr-0.5 text-[2.6rem] text-second">₦</span>
            {value > 0 ? value.toLocaleString("en-NG") : <span className="text-muted-foreground/30">0</span>}
          </p>
        )}
        <p
          id="amount-note"
          role={problem ? "alert" : undefined}
          className={cn(
            "mt-2 rounded-full px-3 py-1 text-sm",
            problem ? "bg-danger-surface text-destructive" : qie !== null ? "amount bg-card font-mono text-[13px] text-foreground ring-1 ring-border" : "text-muted-foreground",
          )}
        >
          {problem ?? (qie !== null ? `≈ ${qie.toFixed(qie < 10 ? 3 : 2)} ${qieSymbol}` : hint)}
        </p>
      </div>

      {note}

      <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${presets.length}, minmax(0, 1fr))` }}>
        {presets.map((preset) => (
          <button
            key={preset}
            type="button"
            aria-pressed={value === preset}
            onClick={() => {
              onAmount(String(preset));
              setAsked(false);
            }}
            className={cn(
              "amount min-h-11 rounded-full border px-1 py-2.5 text-[13px] font-semibold transition-colors",
              value === preset ? "border-foreground bg-foreground text-background" : "border-border bg-card hover:bg-muted",
            )}
          >
            {formatNaira(preset)}
          </button>
        ))}
      </div>

      {desktop ? null : <Keypad onKey={(key) => onAmount(applyKey(amount, key))} />}

      <div className="mt-auto md:mt-2">
        <Button type="submit" size="lg" className="w-full">
          {ask ? "Continue" : "Review payment"}
        </Button>
      </div>
    </form>
  );
}
