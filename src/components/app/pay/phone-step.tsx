"use client";

import { useQuery } from "@tanstack/react-query";
import { Check } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";

import { Button } from "@/components/ui/button";
import { type NgNetwork, SERVICES, type ServiceEntry } from "@/config/services";
import { formatNgPhone, isValidNgPhone, normalizeNgPhone } from "@/lib/phone";
import { isTestnet } from "@/lib/network";
import { demoLineQuery } from "@/lib/query-keys";
import { cn } from "@/lib/utils";

import { SavedPhoneChips } from "../saved-recipients";
import { OperatorLogo } from "./operator-logo";

/**
 * Who it's for (PayPal's focused number field, Refero 8ba40476): the number, the network read from its prefix,
 * and the four networks to pick from when the number was ported (ported numbers keep their old prefix).
 */

export const NETWORKS: readonly NgNetwork[] = ["mtn", "airtel", "glo", "9mobile"];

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
  // VTpass sandbox test numbers are valid wherever this deployment runs on the sandbox (local, staging).
  const demo = useQuery(demoLineQuery());
  const valid = isValidNgPhone(phone, { sandbox: isTestnet || Boolean(demo.data?.sandbox) });
  const service = serviceFor(kind, network);
  const showUnknown = phone.length >= 4 && !detected && !network;

  return (
    <form
      className="flex flex-1 flex-col gap-6"
      onSubmit={(e) => {
        e.preventDefault();
        if (valid && network) onContinue();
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
            autoFocus
            placeholder="0803 123 4567"
            value={formatNgPhone(phone)}
            onChange={(e) => onPhone(normalizeNgPhone(e.target.value))}
            className="amount h-[4.5rem] w-full rounded-[22px] border border-border bg-card pl-5 pr-32 font-display text-[1.75rem] font-semibold tracking-[-0.03em] outline-none transition-shadow placeholder:text-muted-foreground/40 focus-visible:border-foreground focus-visible:ring-[3px] focus-visible:ring-foreground/10"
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
                {service.shortName}
              </motion.span>
            ) : null}
          </AnimatePresence>
        </div>
        {showUnknown ? (
          <p className="text-sm text-muted-foreground">We don&apos;t know this prefix. Pick the network below.</p>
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
        <div role="radiogroup" className="grid grid-cols-4 gap-2">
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
                onClick={() => onNetwork(n)}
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
        <p className="px-1 text-xs text-muted-foreground">Ported your number? Pick the network it&apos;s on now.</p>
      </fieldset>

      <div className="mt-auto md:mt-2">
        <Button type="submit" size="lg" className="w-full" disabled={!valid || !network}>
          Continue
        </Button>
      </div>
    </form>
  );
}
