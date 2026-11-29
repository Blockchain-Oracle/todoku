"use client";

import { Check, FlaskConical } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { FormError } from "@/components/ui/form-error";
import { type NgNetwork, SERVICES, type ServiceEntry } from "@/config/services";
import { DEMO_LINE } from "@/config/constants";
import { useTestMode } from "@/hooks/use-test-mode";
import { formatNgPhone, isValidNgPhone, normalizeNgPhone } from "@/lib/phone";
import { cn } from "@/lib/utils";
import { radioKeys } from "@/lib/radio-keys";

import { SavedPhoneChips } from "../saved-recipients";
import { OperatorLogo } from "./operator-logo";

/**
 * Who it's for: the number, the network read from its prefix,
 * and the four networks to pick from when the number was ported (ported numbers keep their old prefix).
 */

export const NETWORKS: readonly NgNetwork[] = ["mtn", "airtel", "glo", "9mobile"];

/** VTpass's test line: in Test mode the only number its test system delivers to. */
const TEST_LINE = DEMO_LINE.sandboxOutcomes[0].number;

export function serviceFor(kind: "airtime" | "data", network: NgNetwork | null): ServiceEntry | null {
  if (!network) return null;
  return SERVICES.find((s) => s.id === `ng-${kind}-${network}`) ?? null;
}

export function PhoneStep({
  kind,
  phone,
  onPhone,
  network,
  detected,
  onNetwork,
  onContinue,
}: {
  kind: "airtime" | "data";
  phone: string;
  onPhone: (phone: string) => void;
  network: NgNetwork | null;
  detected: NgNetwork | null;
  onNetwork: (network: NgNetwork) => void;
  onContinue: () => void;
}) {
  // Test mode: VTpass's test numbers are valid, and only its test line receives airtime or data.
  const testMode = useTestMode();
  const valid = isValidNgPhone(phone, { sandbox: testMode });
  const service = serviceFor(kind, network);
  const showUnknown = phone.length >= 4 && !detected && !network;
  const input = useRef<HTMLInputElement>(null);
  const networks = useRef<HTMLDivElement>(null);
  const [error, setError] = useState<{ field: "phone" | "network"; text: string } | null>(null);

  // The number field takes focus on a desktop; on a phone that would throw the keyboard up before anything is seen.
  useEffect(() => {
    if (window.matchMedia("(pointer: fine)").matches) input.current?.focus();
  }, []);

  return (
    <form
      noValidate
      className="flex flex-1 flex-col gap-6"
      onSubmit={(e) => {
        e.preventDefault();
        // The button stays on: pressing it says what is missing and puts you there.
        if (!valid) {
          setError({ field: "phone", text: "Enter the 11-digit number, like 0803 123 4567." });
          input.current?.focus();
          return;
        }
        if (!network) {
          setError({ field: "network", text: "Pick the network this number is on." });
          networks.current?.querySelector<HTMLElement>('[role="radio"]')?.focus();
          return;
        }
        setError(null);
        onContinue();
      }}
    >
      <div className="space-y-2">
        <label htmlFor="phone" className="px-1 font-mono text-[11px] uppercase tracking-[0.08em] text-muted-foreground">
          Phone number
        </label>
        <div className="relative">
          <input
            id="phone"
            name="phone"
            type="tel"
            inputMode="tel"
            autoComplete="tel-national"
            enterKeyHint="next"
            ref={input}
            placeholder="e.g. 0803 123 4567…"
            aria-invalid={error?.field === "phone" || undefined}
            aria-describedby={error?.field === "phone" ? "phone-error" : showUnknown ? "phone-hint" : undefined}
            value={formatNgPhone(phone)}
            onChange={(e) => {
              onPhone(normalizeNgPhone(e.target.value));
              if (error?.field === "phone") setError(null);
            }}
            className="amount h-[4.5rem] w-full rounded-[22px] border border-border bg-card pl-5 pr-32 font-display text-[1.75rem] font-semibold tracking-[-0.03em] outline-none transition-shadow placeholder:text-xl placeholder:text-muted-foreground/50 focus-visible:border-foreground focus-visible:ring-[3px] focus-visible:ring-foreground/10"
          />
          <AnimatePresence>
            {service ? (
              <motion.span
                key={service.id}
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.9 }}
                className="absolute right-3 top-1/2 flex -translate-y-1/2 items-center gap-1.5 rounded-full bg-butter py-1 pl-1 pr-3 text-sm font-semibold"
              >
                <OperatorLogo name={service.shortName} logo={service.logo} className="size-7" />
                <span translate="no">{service.shortName}</span>
              </motion.span>
            ) : null}
          </AnimatePresence>
        </div>
        <div role="status">
          {showUnknown ? (
            <p id="phone-hint" className="text-sm text-muted-foreground">
              We don’t know this prefix. Pick the network below.
            </p>
          ) : null}
        </div>
        {error?.field === "phone" ? <FormError id="phone-error">{error.text}</FormError> : null}
        {testMode && phone !== TEST_LINE ? (
          <div className="flex items-start gap-2 rounded-2xl bg-butter/60 px-3 py-2.5 text-sm">
            <FlaskConical className="mt-0.5 size-4 shrink-0" />
            <p className="flex-1">
              <span className="font-semibold">Test mode:</span> VTpass’s test system only delivers to{" "}
              <span className="amount font-semibold">{formatNgPhone(TEST_LINE)}</span>. Other numbers fail and are
              refunded.
            </p>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="shrink-0 bg-background"
              onClick={() => {
                onPhone(TEST_LINE);
                onNetwork("mtn");
                setError(null);
              }}
            >
              Use it
            </Button>
          </div>
        ) : null}
      </div>

      <SavedPhoneChips
        active={phone}
        onPick={(b) => {
          onPhone(b.recipient);
          const saved = NETWORKS.find((n) => b.service.id.endsWith(`-${n}`));
          if (saved) onNetwork(saved);
        }}
      />

      <fieldset className="space-y-2">
        <legend className="px-1 font-mono text-[11px] uppercase tracking-[0.08em] text-muted-foreground">
          Network{detected && network !== detected ? " · you changed it" : ""}
        </legend>
        <div ref={networks} role="radiogroup" aria-label="Network" onKeyDown={radioKeys} className="grid grid-cols-4 gap-2">
          {NETWORKS.map((n) => {
            const s = serviceFor(kind, n);
            if (!s) return null;
            const active = network === n;
            return (
              <button
                key={n}
                type="button"
                role="radio"
                aria-checked={active}
                tabIndex={active || (!network && n === NETWORKS[0]) ? 0 : -1}
                onClick={() => {
                  onNetwork(n);
                  if (error?.field === "network") setError(null);
                }}
                className={cn(
                  "relative flex flex-col items-center gap-1.5 rounded-[20px] border px-1 py-3 text-xs font-semibold transition-colors",
                  active ? "border-foreground bg-card ring-1 ring-foreground" : "border-border hover:bg-muted",
                )}
              >
                <OperatorLogo name={s.shortName} logo={s.logo} className="size-9" />
                {s.shortName}
                {active ? (
                  <span className="absolute right-1.5 top-1.5 grid size-4 place-items-center rounded-full bg-foreground">
                    <Check className="size-3 text-background" />
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
        <p className="px-1 text-xs text-muted-foreground">Ported your number? Pick the network it’s on now.</p>
        {error?.field === "network" ? <FormError>{error.text}</FormError> : null}
      </fieldset>

      <div className="mt-auto md:mt-2">
        <Button type="submit" size="lg" className="w-full">
          Continue
        </Button>
      </div>
    </form>
  );
}
