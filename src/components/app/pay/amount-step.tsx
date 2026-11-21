"use client";

import { useQuery } from "@tanstack/react-query";

import { Button } from "@/components/ui/button";
import { LIMITS, PAY, QUOTE } from "@/config/constants";
import type { ServiceEntry } from "@/config/services";
import { useIsDesktop } from "@/hooks/use-media-query";
import { formatNaira } from "@/lib/format";
import { qieSymbol } from "@/lib/network";
import { pricesQuery } from "@/lib/query-keys";
import { cn } from "@/lib/utils";

import { Keypad, applyKey } from "./keypad";
import { RecipientLine } from "./recipient-line";

/**
 * Airtime amount (Fuse's amount screen, Refero 858e208b): the naira amount large, what it is in QIE under it,
 * quick amounts, then the number pad on phones or a plain field on desktop.
 */

/** The largest naira amount one order can carry at today's rate (the order cap is in QUSDC). */
export function maxNairaPerOrder(ngnPerUsd: number): number {
  const effective = ngnPerUsd * (1 - QUOTE.rateMarginBps / 10_000);
  return Math.floor((LIMITS.maxOrderQusdc * effective) / 100) * 100;
}

export function AmountStep({
  service,
  phone,
  amount,
  onAmount,
  onChangeRecipient,
  onReview,
}: {
  service: ServiceEntry;
  phone: string;
  amount: string;
  onAmount: (amount: string) => void;
  onChangeRecipient: () => void;
  onReview: () => void;
}) {
  const desktop = useIsDesktop();
  const prices = useQuery(pricesQuery());
  const value = Number(amount || "0");
  const min = service.minLocal ?? 1;
  const max = prices.data ? maxNairaPerOrder(prices.data.ngnPerUsd) : null;
  const qie =
    prices.data && value > 0 ? value / prices.data.ngnPerUsd / prices.data.qieUsd : null;

  const problem =
    value > 0 && value < min
      ? `The smallest ${service.shortName} top-up is ${formatNaira(min)}`
      : max !== null && value > max
        ? `Up to ${formatNaira(max)} in one order`
        : null;

  return (
    <div className="flex flex-1 flex-col gap-5">
      <RecipientLine service={service} phone={phone} onChange={onChangeRecipient} />

      <div className="flex flex-col items-center gap-1 py-4 text-center">
        {desktop ? (
          <label className="flex items-baseline justify-center font-display font-extrabold tracking-tight">
            <span className="text-4xl text-muted-foreground">₦</span>
            <input
              autoFocus
              inputMode="numeric"
              aria-label="Amount in naira"
              value={amount}
              onChange={(e) => onAmount(e.target.value.replace(/\D/g, "").replace(/^0+/, "").slice(0, 6))}
              placeholder="0"
              className="amount w-[6ch] bg-transparent text-6xl outline-none placeholder:text-muted-foreground/40"
              style={{ width: `${Math.max(1, amount.length) + 0.5}ch` }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && value >= min && !problem) onReview();
              }}
            />
          </label>
        ) : (
          <p aria-live="polite" className="amount font-display text-6xl font-extrabold tracking-tight">
            <span className="text-4xl text-muted-foreground">₦</span>
            {value > 0 ? value.toLocaleString("en-NG") : <span className="text-muted-foreground/40">0</span>}
          </p>
        )}
        <p className={cn("text-sm", problem ? "text-destructive" : "text-muted-foreground")}>
          {problem ?? (qie !== null ? `≈ ${qie.toFixed(qie < 10 ? 3 : 2)} ${qieSymbol}` : "Airtime goes straight to the number")}
        </p>
      </div>

      <div className="grid grid-cols-5 gap-1.5">
        {PAY.airtimePresetsNgn.map((preset) => (
          <button
            key={preset}
            type="button"
            onClick={() => onAmount(String(preset))}
            className={cn(
              "amount rounded-full border px-1 py-2 text-[13px] font-semibold transition-colors",
              value === preset ? "border-foreground bg-foreground text-background" : "border-border hover:bg-muted",
            )}
          >
            {formatNaira(preset)}
          </button>
        ))}
      </div>

      {desktop ? null : <Keypad onKey={(key) => onAmount(applyKey(amount, key))} />}

      <div className="mt-auto md:mt-2">
        <Button size="lg" className="w-full" disabled={value < min || Boolean(problem)} onClick={onReview}>
          Review
        </Button>
      </div>
    </div>
  );
}
