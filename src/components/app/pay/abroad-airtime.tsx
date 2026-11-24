"use client";

import { useQuery } from "@tanstack/react-query";
import { Check } from "lucide-react";
import { useRef, useState } from "react";

import { serviceById } from "@/config/services";
import { Button } from "@/components/ui/button";
import { FormError } from "@/components/ui/form-error";
import { formatLocal } from "@/lib/format";
import { ABROAD_COUNTRIES, type AbroadCountryCode, formatIntlPhone, normalizeIntlPhone } from "@/lib/intl-phone";
import { type AbroadInfo, abroadLimitsQuery } from "@/lib/query-keys";
import { cn } from "@/lib/utils";

import { OperatorLogo } from "./operator-logo";
import type { ReviewRequest } from "./review-sheet";

/**
 * Airtime abroad (S14): Kenya and Ghana through Fonbnk, on one screen: network, number, amount. Same look as the
 * Nigerian number step; the review sheet and the order page are the same ones, in shillings or cedis.
 */

const label = "px-1 font-mono text-[11px] uppercase tracking-[0.08em] text-muted-foreground";

export function AbroadAirtime({
  country,
  onReview,
}: {
  country: AbroadInfo["countries"][number];
  onReview: (request: ReviewRequest) => void;
}) {
  const rules = ABROAD_COUNTRIES[country.code as AbroadCountryCode];
  const [carrier, setCarrier] = useState(country.carriers[0]?.serviceId ?? null);
  const [phone, setPhone] = useState("");
  const [amount, setAmount] = useState("");
  const [error, setError] = useState<{ field: "phone" | "amount"; text: string } | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const limits = useQuery(abroadLimitsQuery(carrier));
  const money = (n: number) => formatLocal(n, country.currency);

  // A different country starts clean: the airtime page mounts this screen afresh for each country (its key).
  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const full = normalizeIntlPhone(country.code as AbroadCountryCode, phone);
    if (!full) {
      setError({ field: "phone", text: `Enter a ${rules.people} mobile number, like ${rules.example}.` });
      input.current?.focus();
      return;
    }
    const value = Number(amount);
    if (!Number.isFinite(value) || value <= 0) {
      setError({ field: "amount", text: "Enter an amount." });
      return;
    }
    if (limits.data && (value < limits.data.min || value > limits.data.max)) {
      setError({ field: "amount", text: `Choose between ${money(limits.data.min)} and ${money(limits.data.max)}.` });
      return;
    }
    const service = carrier ? serviceById(carrier) : undefined;
    if (!service) return;
    setError(null);
    onReview({
      service,
      phone: full,
      amountLocal: value,
      who: { title: formatIntlPhone(full), subtitle: `${service.name} airtime` },
    });
  };

  return (
    <form noValidate onSubmit={submit} className="flex flex-1 flex-col gap-6">
      <fieldset className="space-y-2">
        <legend className={label}>Network</legend>
        <div role="radiogroup" aria-label="Network" className="grid grid-cols-3 gap-2">
          {country.carriers.map((c) => {
            const active = carrier === c.serviceId;
            return (
              <button
                key={c.serviceId}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => setCarrier(c.serviceId)}
                className={cn(
                  "relative flex flex-col items-center gap-1.5 rounded-[20px] border px-1 py-3 text-xs font-semibold transition-colors",
                  active ? "border-foreground bg-card ring-1 ring-foreground" : "border-border hover:bg-muted",
                )}
              >
                <OperatorLogo name={c.shortName} logo={c.logo} className="size-9" />
                <span translate="no">{c.shortName}</span>
                {active ? (
                  <span className="absolute right-1.5 top-1.5 grid size-4 place-items-center rounded-full bg-foreground">
                    <Check className="size-3 text-background" />
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      </fieldset>

      <div className="space-y-2">
        <label htmlFor="abroad-phone" className={label}>
          Phone number
        </label>
        <div className="flex h-[4.5rem] items-center rounded-[22px] border border-border bg-card pl-5 focus-within:border-foreground focus-within:ring-[3px] focus-within:ring-foreground/10">
          <span className="amount shrink-0 font-display text-[1.4rem] font-semibold text-muted-foreground">
            {rules.flag} +{rules.dial}
          </span>
          <input
            id="abroad-phone"
            ref={input}
            type="tel"
            inputMode="tel"
            autoComplete="tel-national"
            placeholder={rules.example}
            value={phone}
            aria-invalid={error?.field === "phone" || undefined}
            onChange={(e) => {
              setPhone(e.target.value.replace(/[^\d\s+]/g, "").slice(0, 16));
              if (error?.field === "phone") setError(null);
            }}
            className="amount h-full min-w-0 flex-1 bg-transparent px-3 font-display text-[1.5rem] font-semibold tracking-[-0.03em] outline-none placeholder:text-lg placeholder:text-muted-foreground/50"
          />
        </div>
        {error?.field === "phone" ? <FormError>{error.text}</FormError> : null}
      </div>

      <div className="space-y-2">
        <label htmlFor="abroad-amount" className={label}>
          Amount in {country.currency}
        </label>
        <input
          id="abroad-amount"
          inputMode="decimal"
          autoComplete="off"
          placeholder={rules.presets[1] ? String(rules.presets[1]) : ""}
          value={amount}
          aria-invalid={error?.field === "amount" || undefined}
          onChange={(e) => {
            setAmount(e.target.value.replace(/[^\d.]/g, "").slice(0, 8));
            if (error?.field === "amount") setError(null);
          }}
          className="amount h-[4.5rem] w-full rounded-[22px] border border-border bg-card px-5 font-display text-[1.75rem] font-semibold tracking-[-0.03em] outline-none placeholder:text-muted-foreground/40 focus-visible:border-foreground focus-visible:ring-[3px] focus-visible:ring-foreground/10"
        />
        <div className="flex flex-wrap gap-2">
          {rules.presets.map((value) => (
            <button
              key={value}
              type="button"
              onClick={() => {
                setAmount(String(value));
                setError(null);
              }}
              className={cn(
                "amount rounded-full border px-3.5 py-1.5 text-sm font-semibold transition-colors",
                amount === String(value) ? "border-foreground bg-foreground text-background" : "border-border hover:bg-muted",
              )}
            >
              {money(value)}
            </button>
          ))}
        </div>
        <p className="px-1 text-xs text-muted-foreground" role="status">
          {limits.data ? `${money(limits.data.min)} to ${money(limits.data.max)} on this network.` : limits.isError ? "Couldn’t load this network’s limits." : " "}
        </p>
        {error?.field === "amount" ? <FormError>{error.text}</FormError> : null}
      </div>

      <div className="mt-auto md:mt-2">
        <Button type="submit" size="lg" className="w-full">
          Continue
        </Button>
      </div>
    </form>
  );
}

/** Nigeria, Kenya, Ghana: shown above the airtime steps once airtime abroad is open. */
export function CountrySwitch({
  value,
  countries,
  onChange,
}: {
  value: "NG" | "KE" | "GH";
  countries: AbroadInfo["countries"];
  onChange: (country: "NG" | "KE" | "GH") => void;
}) {
  const options = [{ code: "NG" as const, name: "Nigeria", flag: "🇳🇬" }, ...countries.map((c) => ({ code: c.code, name: c.name, flag: ABROAD_COUNTRIES[c.code].flag }))];
  return (
    <div role="radiogroup" aria-label="Country" className="flex gap-1 rounded-full bg-muted p-1">
      {options.map((o) => (
        <button
          key={o.code}
          type="button"
          role="radio"
          aria-checked={value === o.code}
          onClick={() => onChange(o.code)}
          className={cn(
            "flex flex-1 items-center justify-center gap-1.5 rounded-full px-3 py-2 text-sm font-semibold transition-colors",
            value === o.code ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
          )}
        >
          <span aria-hidden>{o.flag}</span>
          {o.name}
        </button>
      ))}
    </div>
  );
}
