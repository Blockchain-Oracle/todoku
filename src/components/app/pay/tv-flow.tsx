"use client";

import { useQuery } from "@tanstack/react-query";
import { RefreshCw, RotateCw, Search } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useRouter } from "next/navigation";
import { Suspense, useMemo, useState } from "react";

import { Button } from "@/components/ui/button";
import { FormError } from "@/components/ui/form-error";
import { Skeleton } from "@/components/ui/skeleton";
import { BILLS } from "@/config/constants";
import { SERVICES, type ServiceEntry, serviceById } from "@/config/services";
import { useStepFocus } from "@/hooks/use-step-focus";
import { useStepParam } from "@/hooks/use-step-param";
import { formatNaira } from "@/lib/format";
import { formatNgPhone } from "@/lib/phone";
import { type PlanView, bouquetLabel } from "@/lib/plans";
import { plansQuery } from "@/lib/query-keys";
import { cn } from "@/lib/utils";
import { radioKeys } from "@/lib/radio-keys";
import type { Prefill } from "@/server/beneficiaries";

import { SavedChips } from "../saved-recipients";
import { useTestMode } from "@/hooks/use-test-mode";

import {
  CheckDot,
  Fact,
  NumberField,
  SmsPhoneField,
  VerifyCard,
  dueLabel,
  useSmsPhone,
  useSmsPhoneValid,
  useVerify,
} from "./bill-parts";
import { TestIds } from "./electricity-flow";
import { OperatorLogo } from "./operator-logo";
import { PayHeader } from "./pay-header";
import { useSaleHome } from "./sale-mode";
import { PrefillFromUrl } from "./pay-flow";
import { RecipientLine } from "./recipient-line";
import { ReviewSheet } from "./review-sheet";
import { useReview } from "./use-review";

/**
 * TV (C2, C3): provider → smartcard, checked with the provider (name, status, due date, bouquet) → renew the
 * bouquet on the card at the provider's own price, or pick another bouquet → review. Showmax runs on a phone
 * number and has nothing to check.
 */

const PROVIDERS: readonly ServiceEntry[] = SERVICES.filter((s) => s.kind === "tv" && s.country === "NG");
const RENEWABLE = new Set(["dstv", "gotv"]);

/** In the URL (?step=bouquet), so the phone's back gesture goes back a step. */
const STEPS = ["card", "bouquet"] as const;

export function TvFlow() {
  const router = useRouter();
  const home = useSaleHome();
  const review = useReview();
  const sandbox = useTestMode();

  const [step, setStep] = useStepParam(STEPS);
  const stepFocus = useStepFocus();
  const [provider, setProvider] = useState<ServiceEntry>(PROVIDERS[0]);
  const [card, setCard] = useState("");
  const [smsPhone, setSmsPhone] = useSmsPhone();

  const phoneBased = provider.recipient === "phone";
  const { verify, result, retry } = useVerify(phoneBased ? null : provider, card);
  const phoneOk = useSmsPhoneValid(phoneBased ? card : smsPhone);
  const ready = phoneBased ? phoneOk : Boolean(result) && phoneOk;
  // Continue stays on; pressing it early says what is still missing.
  const [tried, setTried] = useState(false);
  const missing = phoneBased
    ? phoneOk
      ? null
      : "Enter the phone number on the Showmax account."
    : !result
      ? verify.state === "checking"
        ? `Checking the card with ${provider.shortName}…`
        : `Enter the ${provider.shortName} smartcard or IUC number and wait for the name.`
      : !phoneOk
        ? "Add a phone number for the receipt text."
        : null;

  const pickProvider = (next: ServiceEntry) => {
    if (next.recipient !== provider.recipient) setCard("");
    setProvider(next);
  };

  const applyPrefill = (prefill: Prefill) => {
    const service = serviceById(prefill.serviceId);
    if (service?.kind !== "tv") return;
    setProvider(service);
    setCard(prefill.recipient);
    if (prefill.contactPhone && service.recipient !== "phone") setSmsPhone(prefill.contactPhone);
  };

  const holder = result?.holderName ?? null;
  const cardLabel = phoneBased ? formatNgPhone(card) : card;
  const contactPhone = phoneBased ? card : smsPhone;

  return (
    <div className="flex min-h-[calc(100dvh-7rem)] flex-col gap-5 pb-[env(safe-area-inset-bottom)] md:min-h-0">
      <PayHeader title="TV" onBack={() => (step === "bouquet" ? setStep("card") : router.push(home))} />

      <Suspense fallback={null}>
        <PrefillFromUrl onPrefill={applyPrefill} />
      </Suspense>

      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={step}
          ref={stepFocus}
          tabIndex={-1}
          role="group"
          aria-label={step === "bouquet" ? "Bouquet" : "Card"}
          initial={{ opacity: 0, x: step === "bouquet" ? 24 : -24 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: step === "bouquet" ? -24 : 24 }}
          transition={{ duration: 0.18, ease: "easeOut" }}
          className="flex flex-1 flex-col outline-none"
        >
          {step === "card" || !ready ? (
            <form
              className="flex flex-1 flex-col gap-5"
              onSubmit={(e) => {
                e.preventDefault();
                if (ready) {
                  setTried(false);
                  setStep("bouquet");
                } else setTried(true);
              }}
            >
              <div role="radiogroup" onKeyDown={radioKeys} aria-label="Provider" className="grid grid-cols-4 gap-2">
                {PROVIDERS.map((p) => {
                  const active = provider.id === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      tabIndex={active ? 0 : -1}
                      onClick={() => pickProvider(p)}
                      className={cn(
                        "relative flex flex-col items-center gap-1.5 rounded-2xl border px-1 py-3 text-xs font-semibold transition-colors",
                        active ? "border-foreground bg-card" : "border-border hover:bg-muted",
                      )}
                    >
                      <OperatorLogo name={p.shortName} logo={p.logo} className="size-9" />
                      {p.shortName}
                      {active ? <CheckDot /> : null}
                    </button>
                  );
                })}
              </div>

              {phoneBased ? (
                <SmsPhoneField
                  label="Phone on your Showmax account"
                  phone={card}
                  onPhone={setCard}
                  hint="The plan goes to the Showmax account on this number."
                />
              ) : (
                <>
                  <NumberField
                    label="Smartcard or IUC number"
                    value={card}
                    onChange={setCard}
                    placeholder={provider.providerServiceId === "startimes" ? "11 digits, e.g. 0212 3456 789…" : "10 digits, e.g. 7012 3456 78…"}
                    maxDigits={BILLS.smartcardDigits.max}
                    help={
                      <p>
                        On the sticker under or behind the decoder.
                        {provider.providerServiceId === "startimes"
                          ? " On StarTimes it’s the 11-digit number on the smartcard."
                          : ` Or press Info (i) on the ${provider.shortName} remote to show it on screen.`}
                      </p>
                    }
                  />
                  <SavedChips
                    kind="smartcard"
                    active={card}
                    onPick={(b) => {
                      const service = serviceById(b.service.id);
                      if (service) setProvider(service);
                      setCard(b.recipient);
                    }}
                  />
                  {sandbox ? (
                    <TestIds
                      ids={[{ label: "Test smartcard", value: BILLS.sandboxIds.smartcard }]}
                      onPick={(id) => setCard(id.value)}
                    />
                  ) : null}
                  <VerifyCard
                    service={provider}
                    verify={verify}
                    noun="smartcard"
                    notFound={`Check the number on the decoder, and that it’s a ${provider.shortName} card.`}
                    onRetry={retry}
                  >
                    {result ? <CardFacts result={result} /> : null}
                  </VerifyCard>
                  {result ? (
                    <SmsPhoneField phone={smsPhone} onPhone={setSmsPhone} hint="The confirmation is texted here." />
                  ) : null}
                </>
              )}

              <div className="mt-auto md:mt-2">
                {tried && missing ? <FormError className="mb-3">{missing}</FormError> : null}
                <Button type="submit" size="lg" className="w-full">
                  Continue
                </Button>
              </div>
            </form>
          ) : (
            <BouquetStep
              provider={provider}
              recipientLine={
                <RecipientLine
                  service={provider}
                  title={holder ?? cardLabel}
                  subtitle={`${provider.name} · ${cardLabel}`}
                  onChange={() => setStep("card")}
                />
              }
              renewal={
                RENEWABLE.has(provider.providerServiceId) && result?.renewalAmount
                  ? { bouquet: result.currentBouquet, amount: result.renewalAmount }
                  : null
              }
              currentCode={result?.currentBouquetCode ?? null}
              onRenew={(amount, bouquet) =>
                review.open({
                  service: provider,
                  amountLocal: amount,
                  bill: { recipient: card, subscriptionType: "renew", contactPhone },
                  who: { title: holder ?? cardLabel, subtitle: `Renew ${bouquet ?? provider.name} · ${cardLabel}` },
                })
              }
              onPick={(plan) =>
                review.open({
                  service: provider,
                  amountLocal: plan.amount,
                  bill: { recipient: card, subscriptionType: "change", planCode: plan.code, contactPhone },
                  who: { title: holder ?? cardLabel, subtitle: `${bouquetLabel(plan.name)} · ${cardLabel}` },
                })
              }
            />
          )}
        </motion.div>
      </AnimatePresence>

      <ReviewSheet request={review.request} onOpenChange={(open) => (open ? undefined : review.close())} />
    </div>
  );
}

function CardFacts({ result }: { result: NonNullable<ReturnType<typeof useVerify>["result"]> }) {
  const due = result.dueDate ? dueLabel(result.dueDate) : null;
  const active = result.status ? /^active$/i.test(result.status) : null;
  return (
    <div className="space-y-1">
      {result.status ? (
        <Fact label="Status" tone={active ? undefined : "warning"}>
          {result.status.charAt(0) + result.status.slice(1).toLowerCase()}
        </Fact>
      ) : null}
      {due ? (
        <Fact label={due.ended ? "Ended" : "Runs until"} tone={due.ended ? "warning" : undefined}>
          {due.label.replace(/^(Due|Ended) /, "")}
        </Fact>
      ) : null}
      {result.currentBouquet ? <Fact label="Bouquet">{result.currentBouquet}</Fact> : null}
      {result.balance !== null ? <Fact label="Decoder balance">{formatNaira(result.balance)}</Fact> : null}
    </div>
  );
}

function BouquetStep({
  provider,
  recipientLine,
  renewal,
  currentCode,
  onRenew,
  onPick,
}: {
  provider: ServiceEntry;
  recipientLine: React.ReactNode;
  renewal: { bouquet: string | null; amount: number } | null;
  currentCode: string | null;
  onRenew: (amount: number, bouquet: string | null) => void;
  onPick: (plan: PlanView) => void;
}) {
  const plans = useQuery(plansQuery(provider.id));
  const [search, setSearch] = useState("");
  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (plans.data?.plans ?? []).filter((p) => !q || p.name.toLowerCase().includes(q));
  }, [plans.data, search]);

  return (
    <div className="flex flex-1 flex-col gap-4">
      {recipientLine}

      {renewal ? (
        <button
          type="button"
          onClick={() => onRenew(renewal.amount, renewal.bouquet)}
          className="flex items-center gap-3 rounded-2xl border border-foreground bg-card p-4 text-left transition-colors hover:bg-muted"
        >
          <span className="grid size-10 shrink-0 place-items-center rounded-full bg-wash">
            <RefreshCw className="size-5 text-success-ink" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block font-semibold">Renew {renewal.bouquet ?? "your bouquet"}</span>
            <span className="block text-xs text-muted-foreground">The same bouquet, at {provider.shortName}’s price</span>
          </span>
          <span className="amount font-display text-lg font-semibold">{formatNaira(renewal.amount)}</span>
        </button>
      ) : null}

      <p className="text-sm font-semibold text-muted-foreground">{renewal ? "Or choose another bouquet" : "Choose a bouquet"}</p>

      <div className="relative">
        <Search className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <input
          type="search"
              autoComplete="off"
              spellCheck={false}
              enterKeyHint="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={`Search ${provider.shortName} bouquets…`}
          aria-label="Search bouquets"
          className="h-11 w-full rounded-full border border-border bg-card pl-10 pr-4 text-base outline-none md:text-[15px] focus-visible:ring-[3px] focus-visible:ring-ring/40"
        />
      </div>

      {plans.isPending ? (
        <div className="space-y-2">
          {Array.from({ length: 5 }, (_, i) => (
            <Skeleton key={i} className="h-14 w-full rounded-2xl" />
          ))}
        </div>
      ) : plans.isError ? (
        <div className="space-y-2 rounded-2xl bg-wash p-4 text-sm">
          <p>Couldn’t load {provider.shortName} bouquets.</p>
          <Button variant="outline" size="sm" onClick={() => plans.refetch()}>
            <RotateCw className="size-3.5" /> Try again
          </Button>
        </div>
      ) : (
        <ul className="space-y-1.5">
          {shown.map((plan) => (
            <li key={plan.code}>
              <button
                type="button"
                onClick={() => onPick(plan)}
                className="flex w-full items-center gap-3 rounded-2xl border border-border p-3 text-left transition-colors hover:bg-muted"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{bouquetLabel(plan.name)}</span>
                  {plan.code === currentCode ? (
                    <span className="text-xs font-semibold text-success-ink">On this card now</span>
                  ) : null}
                </span>
                <span className="amount font-semibold">{formatNaira(plan.amount)}</span>
              </button>
            </li>
          ))}
          {shown.length === 0 ? (
            <li className="flex flex-col items-center gap-3 py-6 text-center text-sm text-muted-foreground">
              No bouquet matches “{search}”.
              <Button variant="outline" size="sm" onClick={() => setSearch("")}>
                Clear search
              </Button>
            </li>
          ) : null}
        </ul>
      )}
    </div>
  );
}
