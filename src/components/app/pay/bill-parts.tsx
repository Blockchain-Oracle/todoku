"use client";

import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  BadgeCheck,
  Check,
  CircleHelp,
  Loader2,
  RotateCw,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { type ReactNode, useEffect, useId, useState } from "react";

import { Button } from "@/components/ui/button";
import { BILLS } from "@/config/constants";
import type { ServiceEntry } from "@/config/services";
import { useDebounced } from "@/hooks/use-debounced";
import {
  type MeterType,
  type VerifyResult,
  formatDay,
  isCompleteRecipient,
} from "@/lib/bills";
import { formatNaira } from "@/lib/format";
import { isTestnet } from "@/lib/network";
import { formatNgPhone, isValidNgPhone, normalizeNgPhone } from "@/lib/phone";
import { demoLineQuery, verifyQuery } from "@/lib/query-keys";
import { cn } from "@/lib/utils";

/**
 * The parts electricity, TV and exam PINs share: the big number field with its "where is it?" helper, the verify
 * card (C2: name, address, minimum, debt, due date, before anyone pays), the phone for the SMS, and a two-way
 * switch (prepaid / postpaid).
 */

/** VTpass's test numbers are valid wherever this deployment runs on its sandbox (local, staging). */
export function useVtpassSandbox(): boolean {
  const demo = useQuery(demoLineQuery());
  return isTestnet || Boolean(demo.data?.sandbox);
}

const SMS_PHONE_KEY = "todoku:sms-phone";

/** The phone VTpass texts tokens and PINs to, remembered on this device (a convenience, never required). */
export function useSmsPhone(): [string, (phone: string) => void] {
  const [phone, setPhone] = useState("");
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(SMS_PHONE_KEY);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- reading this device's storage after mount
      if (saved) setPhone(saved);
    } catch {
      // Private mode or blocked storage: start empty.
    }
  }, []);
  const update = (next: string) => {
    setPhone(next);
    try {
      window.localStorage.setItem(SMS_PHONE_KEY, next);
    } catch {
      // Not saved; the field still works.
    }
  };
  return [phone, update];
}

export function SmsPhoneField({
  phone,
  onPhone,
  hint,
  label = "Your phone, for the SMS",
}: {
  phone: string;
  onPhone: (phone: string) => void;
  hint: string;
  label?: string;
}) {
  const id = useId();
  const sandbox = useVtpassSandbox();
  const complete = phone.length >= 11;
  const invalid = complete && !isValidNgPhone(phone, { sandbox });
  return (
    <div className="space-y-1.5">
      <label
        htmlFor={id}
        className="text-sm font-semibold text-muted-foreground"
      >
        {label}
      </label>
      <input
        id={id}
        type="tel"
        inputMode="tel"
        autoComplete="tel-national"
        placeholder="0803 123 4567"
        value={formatNgPhone(phone)}
        onChange={(e) => onPhone(normalizeNgPhone(e.target.value))}
        aria-invalid={invalid}
        className="amount h-12 w-full rounded-2xl border border-border bg-card px-4 text-lg font-semibold outline-none transition-shadow placeholder:font-normal placeholder:text-muted-foreground/50 focus-visible:ring-[3px] focus-visible:ring-ring/40 aria-invalid:border-destructive"
      />
      <p
        className={cn(
          "text-xs",
          invalid ? "text-destructive" : "text-muted-foreground",
        )}
      >
        {invalid ? "Enter a Nigerian mobile number" : hint}
      </p>
    </div>
  );
}

export function useSmsPhoneValid(phone: string): boolean {
  const sandbox = useVtpassSandbox();
  return isValidNgPhone(phone, { sandbox });
}

/** A meter, smartcard or profile number: big, digits only, with a helper that opens under it. */
export function NumberField({
  label,
  value,
  onChange,
  placeholder,
  maxDigits,
  help,
  helpLabel = "Where do I find it?",
  autoFocus = false,
}: {
  label: string;
  value: string;
  onChange: (digits: string) => void;
  placeholder: string;
  maxDigits: number;
  help?: ReactNode;
  helpLabel?: string;
  autoFocus?: boolean;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <label
          htmlFor={id}
          className="text-sm font-semibold text-muted-foreground"
        >
          {label}
        </label>
        {help ? (
          <button
            type="button"
            onClick={() => setOpen((o) => !o)}
            aria-expanded={open}
            className="inline-flex items-center gap-1 text-sm font-semibold text-foreground underline-offset-4 hover:underline"
          >
            <CircleHelp className="size-4" /> {helpLabel}
          </button>
        ) : null}
      </div>
      <input
        id={id}
        inputMode="numeric"
        autoComplete="off"
        autoFocus={autoFocus}
        placeholder={placeholder}
        value={value}
        onChange={(e) =>
          onChange(e.target.value.replace(/\D/g, "").slice(0, maxDigits))
        }
        className="amount h-16 w-full rounded-2xl border border-border bg-card px-4 font-display text-2xl font-bold tracking-wide outline-none transition-shadow placeholder:text-muted-foreground/50 focus-visible:ring-[3px] focus-visible:ring-ring/40"
      />
      <AnimatePresence initial={false}>
        {open && help ? (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="overflow-hidden"
          >
            <div className="rounded-2xl bg-wash p-3 text-sm">{help}</div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}

/** Two choices side by side (prepaid / postpaid, renew / change). */
export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className="grid grid-cols-2 gap-1 rounded-full bg-muted p-1"
    >
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            "rounded-full py-2 text-sm font-semibold transition-colors",
            value === o.value
              ? "bg-card text-foreground shadow-sm"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export type VerifyState =
  | { state: "idle" }
  | { state: "checking" }
  | { state: "done"; result: VerifyResult };

/**
 * The verify card (Revolut's recipient card, Refero 30b2414d): who the account belongs to, checked with the
 * biller before any money moves. Problems are explained and never let the payer continue unverified.
 */
export function VerifyCard({
  service,
  verify,
  noun,
  notFound,
  onRetry,
  children,
}: {
  service: ServiceEntry;
  verify: VerifyState;
  /** "meter", "smartcard", "profile". */
  noun: string;
  /** What to check when the number isn't found. */
  notFound: string;
  onRetry: () => void;
  /** Facts under the name: address, minimum, debt, due date. */
  children?: ReactNode;
}) {
  if (verify.state === "idle") return null;
  if (verify.state === "checking") {
    return (
      <div
        aria-live="polite"
        className="flex items-center gap-3 rounded-2xl border border-border p-4 text-sm text-muted-foreground"
      >
        <Loader2 className="size-4 animate-spin" />
        Checking with {service.name}…
      </div>
    );
  }
  const r = verify.result;
  if (r.ok && r.holderName) {
    return (
      <motion.section
        aria-live="polite"
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        className="space-y-2 rounded-2xl border border-success-ink/25 bg-success/10 p-4"
      >
        <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-success-ink">
          <BadgeCheck className="size-4" /> {service.shortName} confirmed this{" "}
          {noun}
        </p>
        <p className="font-display text-xl font-bold tracking-tight">
          {r.holderName}
        </p>
        {children}
      </motion.section>
    );
  }

  const problem =
    r.problem === "cannot_vend"
      ? {
          title: `This ${noun} can't be paid right now`,
          body: `${service.name} isn't accepting payments for it. Contact ${service.shortName}.`,
          retry: false,
        }
      : r.problem === "not_open"
        ? {
            title: `${service.shortName} payments aren't open yet`,
            body: "We're switching on our live provider. Check back soon.",
            retry: false,
          }
        : r.problem === "rate_limited"
          ? {
              title: "Too many checks",
              body: "Wait a minute, then try again.",
              retry: true,
            }
          : r.problem === "provider_unavailable"
            ? {
                title: `Can't reach ${service.shortName} right now`,
                body: `We check every ${noun} before you pay. Try again in a moment.`,
                retry: true,
              }
            : {
                title: `We couldn't find this ${noun} with ${service.name}`,
                body: notFound,
                retry: false,
              };

  return (
    <section
      role="alert"
      className="flex gap-3 rounded-2xl bg-danger-surface p-4 text-sm text-destructive"
    >
      <AlertTriangle className="mt-0.5 size-4 shrink-0" />
      <div>
        <p className="font-semibold">{problem.title}</p>
        <p>{problem.body}</p>
        {problem.retry ? (
          <Button
            variant="outline"
            size="sm"
            className="mt-2 bg-background"
            onClick={onRetry}
          >
            <RotateCw className="size-3.5" /> Try again
          </Button>
        ) : null}
      </div>
    </section>
  );
}

/** One fact on the verify card: "Address", "Minimum ₦500". */
export function Fact({
  label,
  children,
  tone,
}: {
  label: string;
  children: ReactNode;
  tone?: "warning";
}) {
  return (
    <div className="flex items-start justify-between gap-3 text-sm">
      <span className="text-muted-foreground">{label}</span>
      <span
        className={cn(
          "text-right font-medium",
          tone === "warning" && "text-warning-foreground",
        )}
      >
        {children}
      </span>
    </div>
  );
}

/** "Due 6 Feb 2025" or "Ended 6 Feb 2025", from a YYYY-MM-DD day. */
export function dueLabel(
  day: string,
  today = new Date(),
): { label: string; ended: boolean } {
  const ended = day < today.toISOString().slice(0, 10);
  return { label: `${ended ? "Ended" : "Due"} ${formatDay(day)}`, ended };
}

/** A naira amount for the verify card, or a dash. */
export function nairaOrDash(value: number | null): string {
  return value === null ? "—" : formatNaira(value);
}

export function CheckDot() {
  return (
    <span className="absolute right-1.5 top-1.5 grid size-4 place-items-center rounded-full bg-foreground">
      <Check className="size-3 text-background" />
    </span>
  );
}

/**
 * Checks the number once typing stops and it has a length the biller could know. The answer stays attached to
 * the number it was for: edit one digit and the card goes back to "checking".
 */
export function useVerify(
  service: ServiceEntry | null,
  number: string,
  type?: string,
) {
  const meterType =
    service?.kind === "electricity"
      ? (type as MeterType | undefined)
      : undefined;
  const settled = useDebounced(
    number,
    meterType === "postpaid"
      ? BILLS.postpaidVerifyDebounceMs
      : BILLS.verifyDebounceMs,
  );
  const complete =
    Boolean(service) && isCompleteRecipient(service!, number, meterType);
  const query = useQuery(
    verifyQuery({
      serviceId: service?.id ?? "",
      number: settled,
      type,
      enabled: complete && settled === number && Boolean(service?.verifiable),
    }),
  );
  const state: VerifyState = !complete
    ? { state: "idle" }
    : query.data && settled === number && !query.isFetching
      ? { state: "done", result: query.data }
      : { state: "checking" };
  const result =
    state.state === "done" && state.result.ok ? state.result : null;
  return { verify: state, result, retry: () => void query.refetch() };
}
