"use client";

import { AlertTriangle, ReceiptText } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Suspense, useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { FormError } from "@/components/ui/form-error";
import { BILLS } from "@/config/constants";
import { type ServiceEntry, serviceById } from "@/config/services";
import { useStepFocus } from "@/hooks/use-step-focus";
import { useStepParam } from "@/hooks/use-step-param";
import type { MeterType } from "@/lib/bills";
import { formatNaira } from "@/lib/format";
import type { Prefill } from "@/server/beneficiaries";

import { SavedChips } from "../saved-recipients";
import { AmountStep } from "./amount-step";
import { useTestMode } from "@/hooks/use-test-mode";

import {
  Fact,
  NumberField,
  Segmented,
  SmsPhoneField,
  VerifyCard,
  useSmsPhone,
  useSmsPhoneValid,
  useVerify,
} from "./bill-parts";
import { DISCOS, DiscoPicker } from "./disco-picker";
import { PayHeader } from "./pay-header";
import { useSaleHome } from "./sale-mode";
import { PrefillFromUrl } from "./pay-flow";
import { RecipientLine } from "./recipient-line";
import { ReviewSheet } from "./review-sheet";
import { useReview } from "./use-review";

/**
 * Electricity (C2, C3): DisCo → prepaid or postpaid → meter number, checked with the DisCo as soon as it's
 * complete (name, address, minimum, debt) → amount → review. Nobody pays for a meter the DisCo hasn't confirmed.
 * The token shows on the order page and goes out by SMS.
 */

const LAST_DISCO_KEY = "todoku:disco";

const METER_TYPES = [
  { value: "prepaid", label: "Prepaid" },
  { value: "postpaid", label: "Postpaid" },
] as const;

/** In the URL (?step=amount), so the phone's back gesture goes back a step. */
const STEPS = ["meter", "amount"] as const;

export function ElectricityFlow() {
  const router = useRouter();
  const home = useSaleHome();
  const review = useReview();
  const sandbox = useTestMode();

  const [step, setStep] = useStepParam(STEPS);
  const stepFocus = useStepFocus();
  const [disco, setDiscoState] = useState<ServiceEntry | null>(null);
  const [meterType, setMeterType] = useState<MeterType>("prepaid");
  const [meter, setMeter] = useState("");
  const [smsPhone, setSmsPhone] = useSmsPhone();
  const [amount, setAmount] = useState("");

  const { verify, result, retry } = useVerify(disco, meter, meterType);
  const phoneOk = useSmsPhoneValid(smsPhone);

  // The DisCo used last on this device, until a prefill or a tap says otherwise.
  useEffect(() => {
    try {
      const last = serviceById(window.localStorage.getItem(LAST_DISCO_KEY) ?? "");
      // eslint-disable-next-line react-hooks/set-state-in-effect -- reading this device's storage after mount
      if (last?.kind === "electricity") setDiscoState((current) => current ?? last);
    } catch {
      // Storage blocked: start without one.
    }
  }, []);

  const setDisco = (next: ServiceEntry) => {
    setDiscoState(next);
    try {
      window.localStorage.setItem(LAST_DISCO_KEY, next.id);
    } catch {
      // Not remembered; nothing else changes.
    }
  };

  const applyPrefill = (prefill: Prefill) => {
    const service = serviceById(prefill.serviceId);
    if (service?.kind !== "electricity") return;
    setDisco(service);
    setMeterType(prefill.meterType === "postpaid" ? "postpaid" : "prepaid");
    setMeter(prefill.recipient);
    if (prefill.contactPhone) setSmsPhone(prefill.contactPhone);
  };

  const back = () => (step === "amount" ? setStep("meter") : router.push(home));
  const canContinue = Boolean(disco && result && phoneOk);
  // Continue stays on; pressing it early says what is still missing.
  const [tried, setTried] = useState(false);
  const missing = !disco
    ? "Pick your DisCo first."
    : meter.length < BILLS.meterDigits.min
      ? `Enter the full ${meterType === "prepaid" ? "meter" : "account"} number.`
      : !result
        ? verify.state === "checking"
          ? "Checking the number with your DisCo…"
          : "We couldn’t confirm this number yet. Check it, the DisCo and the meter type."
        : !phoneOk
          ? "Add a phone number for the token text."
          : null;
  const label = meterType === "prepaid" ? "Prepaid" : "Postpaid";

  return (
    <div className="flex min-h-[calc(100dvh-7rem)] flex-col gap-5 pb-[env(safe-area-inset-bottom)] md:min-h-0">
      <PayHeader
        title="Electricity"
        onBack={back}
        aside={
          <Link
            href="/app/orders?kind=electricity"
            className="inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1.5 text-sm font-semibold transition-colors hover:bg-muted"
          >
            <ReceiptText className="size-4" /> Find a token
          </Link>
        }
      />

      <Suspense fallback={null}>
        <PrefillFromUrl onPrefill={applyPrefill} />
      </Suspense>

      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={step}
          ref={stepFocus}
          tabIndex={-1}
          role="group"
          aria-label={step === "amount" ? "Amount" : "Meter"}
          initial={{ opacity: 0, x: step === "amount" ? 24 : -24 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: step === "amount" ? -24 : 24 }}
          transition={{ duration: 0.18, ease: "easeOut" }}
          className="flex flex-1 flex-col outline-none"
        >
          {step === "meter" || !disco || !result ? (
            <form
              className="flex flex-1 flex-col gap-5"
              noValidate
              onSubmit={(e) => {
                e.preventDefault();
                if (canContinue) {
                  setTried(false);
                  setStep("amount");
                } else setTried(true);
              }}
            >
              <DiscoPicker value={disco} onChange={setDisco} />

              <Segmented label="Meter type" value={meterType} options={METER_TYPES} onChange={setMeterType} />

              <NumberField
                label={meterType === "prepaid" ? "Meter number" : "Account number"}
                value={meter}
                onChange={setMeter}
                placeholder={meterType === "prepaid" ? "e.g. 4512 3456 789…" : "The number on your bill…"}
                maxDigits={BILLS.meterDigits.max}
                help={
                  meterType === "prepaid" ? (
                    <p>
                      It’s printed on the front of the meter and on any old token receipt. On the meter’s keypad,{" "}
                      <span className="font-semibold">65</span> shows it on most meters,{" "}
                      <span className="font-semibold">804</span> on MOJEC and <span className="font-semibold">#4#</span> on
                      CONLOG.
                    </p>
                  ) : (
                    <p>It’s the account number on your monthly bill from {disco?.shortName ?? "your DisCo"}.</p>
                  )
                }
              />

              <SavedChips
                kind="meter"
                active={meter}
                onPick={(b) => {
                  const service = serviceById(b.service.id);
                  if (service) setDisco(service);
                  setMeterType(b.meterType === "postpaid" ? "postpaid" : "prepaid");
                  setMeter(b.recipient);
                }}
              />

              {sandbox ? (
                <TestIds
                  ids={[
                    { label: "Test prepaid meter", value: BILLS.sandboxIds.prepaidMeter, type: "prepaid" as const },
                    { label: "Test postpaid account", value: BILLS.sandboxIds.postpaidMeter, type: "postpaid" as const },
                  ]}
                  onPick={(id) => {
                    if (!disco) setDisco(DISCOS[0]);
                    setMeterType(id.type);
                    setMeter(id.value);
                  }}
                />
              ) : null}

              {disco ? (
                <VerifyCard
                  service={disco}
                  verify={verify}
                  noun={meterType === "prepaid" ? "meter" : "account"}
                  notFound={`Check the number, the DisCo and whether it’s ${meterType === "prepaid" ? "postpaid" : "prepaid"} instead.`}
                  onRetry={retry}
                >
                  {result ? <MeterFacts result={result} meterType={meterType} /> : null}
                </VerifyCard>
              ) : null}

              {result ? (
                <SmsPhoneField
                  phone={smsPhone}
                  onPhone={setSmsPhone}
                  hint={meterType === "prepaid" ? "The token is texted here and kept on your receipt." : "The receipt is texted here."}
                />
              ) : null}

              <div className="mt-auto space-y-3 md:mt-2">
                {tried && missing ? <FormError>{missing}</FormError> : null}
                <Button type="submit" size="lg" className="w-full">
                  Continue
                </Button>
              </div>
            </form>
          ) : (
            <AmountStep
              service={disco}
              recipient={
                <RecipientLine
                  service={disco}
                  title={result.holderName ?? meter}
                  subtitle={`${disco.shortName} ${label.toLowerCase()} · ${meter}`}
                  onChange={() => setStep("meter")}
                />
              }
              amount={amount}
              onAmount={setAmount}
              presets={BILLS.electricityPresetsNgn}
              min={result.minimumAmount ?? undefined}
              minCopy={minimumCopy(disco, result.minimumAmount)}
              hint={meterType === "prepaid" ? "Your token shows on the receipt and by SMS" : "Paid straight to your account"}
              note={<OwedNote result={result} meterType={meterType} onPayOwed={(owed) => setAmount(String(Math.ceil(owed)))} />}
              onReview={() =>
                review.open({
                  service: disco,
                  amountLocal: Number(amount),
                  bill: { recipient: meter, meterType, contactPhone: smsPhone },
                  who: {
                    title: result.holderName ?? meter,
                    subtitle: `${disco.name} ${label.toLowerCase()} · ${meter}`,
                  },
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

/** The smallest payment: the meter's own minimum when it is the higher one, else the DisCo's. */
function minimumCopy(disco: ServiceEntry, meterMinimum: number | null): string {
  const discoMinimum = disco.minLocal ?? 0;
  return meterMinimum && meterMinimum >= discoMinimum
    ? `The minimum for this meter is ${formatNaira(meterMinimum)}`
    : `The smallest ${disco.shortName} payment is ${formatNaira(discoMinimum)}`;
}

function MeterFacts({ result, meterType }: { result: NonNullable<ReturnType<typeof useVerify>["result"]>; meterType: MeterType }) {
  const debt = meterType === "prepaid" ? (result.arrears ?? 0) : 0;
  const owed = meterType === "postpaid" ? (result.outstanding ?? result.arrears ?? 0) : 0;
  return (
    <div className="space-y-1">
      {result.address ? <Fact label="Address">{result.address}</Fact> : null}
      {result.minimumAmount ? <Fact label="Minimum">{formatNaira(result.minimumAmount)}</Fact> : null}
      {debt > 0 ? (
        <Fact label="Debt on meter" tone="warning">
          {formatNaira(debt)}
        </Fact>
      ) : null}
      {owed > 0 ? <Fact label="Owed">{formatNaira(owed)}</Fact> : null}
    </div>
  );
}

function OwedNote({
  result,
  meterType,
  onPayOwed,
}: {
  result: NonNullable<ReturnType<typeof useVerify>["result"]>;
  meterType: MeterType;
  onPayOwed: (owed: number) => void;
}) {
  if (meterType === "prepaid" && (result.arrears ?? 0) > 0) {
    return (
      <p className="flex gap-2 rounded-2xl bg-warning p-3 text-sm text-warning-foreground">
        <AlertTriangle className="mt-0.5 size-4 shrink-0" />
        This meter owes {formatNaira(result.arrears!)}. The DisCo takes it from this payment first, so you get fewer units.
      </p>
    );
  }
  const owed = result.outstanding ?? result.arrears ?? 0;
  if (meterType === "postpaid" && owed > 0) {
    return (
      <div className="flex items-center justify-between gap-3 rounded-2xl bg-wash p-3 text-sm">
        <span>This account owes {formatNaira(owed)}.</span>
        <Button type="button" variant="outline" size="sm" className="bg-background" onClick={() => onPayOwed(owed)}>
          Pay {formatNaira(owed)}
        </Button>
      </div>
    );
  }
  return null;
}

/** On VTpass's sandbox only: the test accounts that verify and deliver, one tap to fill in. */
export function TestIds<T extends { label: string; value: string }>({ ids, onPick }: { ids: T[]; onPick: (id: T) => void }) {
  return (
    <div className="space-y-2">
      <p className="text-sm font-semibold text-muted-foreground">Test accounts (sandbox)</p>
      <div className="flex flex-wrap gap-2">
        {ids.map((id) => (
          <button
            key={id.value}
            type="button"
            onClick={() => onPick(id)}
            className="rounded-full border border-dashed border-border px-3 py-1.5 text-sm font-semibold transition-colors hover:bg-muted"
          >
            {id.label} <span className="amount font-normal text-muted-foreground">{id.value}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
