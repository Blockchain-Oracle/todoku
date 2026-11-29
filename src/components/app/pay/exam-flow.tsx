"use client";

import { useQuery } from "@tanstack/react-query";
import { Minus, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { BILLS } from "@/config/constants";
import { type ServiceEntry, serviceById } from "@/config/services";
import { formatNaira } from "@/lib/format";
import type { PlanView } from "@/lib/plans";
import { plansQuery } from "@/lib/query-keys";
import { cn } from "@/lib/utils";
import { radioKeys } from "@/lib/radio-keys";

import { useTestMode } from "@/hooks/use-test-mode";

import {
  CheckDot,
  NumberField,
  SmsPhoneField,
  VerifyCard,
  useSmsPhone,
  useSmsPhoneValid,
  useVerify,
} from "./bill-parts";
import { TestIds } from "./electricity-flow";
import { OperatorLogo } from "./operator-logo";
import { PayHeader } from "./pay-header";
import { useSaleHome } from "./sale-mode";
import { ReviewSheet } from "./review-sheet";
import { useReview } from "./use-review";
import { LoadError } from "../load-error";

/**
 * Exam PINs (C14, add-on 6): WAEC result checker PINs, as many as needed, or a JAMB UTME e-PIN for a profile
 * JAMB confirms by name. The PINs show on the private receipt and go out by SMS. Sold at JAMB's and WAEC's own
 * prices (VTpass: "Do not sell more than the approved pricing").
 */

const WAEC = serviceById("ng-exam-waec")!;
const JAMB = serviceById("ng-exam-jamb")!;

const JAMB_TYPES: Record<string, string> = {
  "utme-mock": "UTME with mock exam",
  "utme-no-mock": "UTME without mock exam",
};

export function ExamFlow() {
  const router = useRouter();
  const home = useSaleHome();
  const review = useReview();
  const [exam, setExam] = useState<ServiceEntry>(WAEC);
  const [smsPhone, setSmsPhone] = useSmsPhone();

  return (
    <div className="flex min-h-[calc(100dvh-7rem)] flex-col gap-5 pb-[env(safe-area-inset-bottom)] md:min-h-0">
      <PayHeader title="Exam PINs" onBack={() => router.push(home)} />

      <div role="radiogroup" onKeyDown={radioKeys} aria-label="Exam" className="grid grid-cols-2 gap-2">
        {[WAEC, JAMB].map((s) => {
          const active = exam.id === s.id;
          return (
            <button
              key={s.id}
              type="button"
              role="radio"
              aria-checked={active}
              tabIndex={active ? 0 : -1}
              onClick={() => setExam(s)}
              className={cn(
                "relative flex items-center gap-3 rounded-2xl border p-3 text-left transition-colors",
                active ? "border-foreground bg-card" : "border-border hover:bg-muted",
              )}
            >
              <OperatorLogo name={s.shortName} logo={s.logo} className="size-11" />
              <span className="min-w-0">
                <span className="block font-semibold">{s.shortName}</span>
                <span className="block text-xs text-muted-foreground">
                  {s.id === WAEC.id ? "Result checker" : "UTME e-PIN"}
                </span>
              </span>
              {active ? <CheckDot /> : null}
            </button>
          );
        })}
      </div>

      {exam.id === WAEC.id ? (
        <WaecForm
          smsPhone={smsPhone}
          onSmsPhone={setSmsPhone}
          onReview={(plan, quantity) =>
            review.open({
              service: WAEC,
              amountLocal: plan.amount * quantity,
              bill: { planCode: plan.code, quantity, contactPhone: smsPhone },
              who: {
                title: `${quantity} WAEC result checker PIN${quantity > 1 ? "s" : ""}`,
                subtitle: `${plan.name} · ${formatNaira(plan.amount)} each`,
              },
            })
          }
        />
      ) : (
        <JambForm
          smsPhone={smsPhone}
          onSmsPhone={setSmsPhone}
          onReview={(plan, profile, holder) =>
            review.open({
              service: JAMB,
              amountLocal: plan.amount,
              bill: { recipient: profile, planCode: plan.code, contactPhone: smsPhone },
              who: { title: holder, subtitle: `JAMB ${JAMB_TYPES[plan.code] ?? plan.name} · profile ${profile}` },
            })
          }
        />
      )}

      <ReviewSheet request={review.request} onOpenChange={(open) => (open ? undefined : review.close())} />
    </div>
  );
}

function WaecForm({
  smsPhone,
  onSmsPhone,
  onReview,
}: {
  smsPhone: string;
  onSmsPhone: (phone: string) => void;
  onReview: (plan: PlanView, quantity: number) => void;
}) {
  const plans = useQuery(plansQuery(WAEC.id));
  const plan = plans.data?.plans[0] ?? null;
  const [quantity, setQuantity] = useState(1);
  const phoneOk = useSmsPhoneValid(smsPhone);

  if (plans.isError) {
    return (
      <LoadError onRetry={() => plans.refetch()} retrying={plans.isFetching}>
        The WAEC price didn’t load.
      </LoadError>
    );
  }

  return (
    <form
      className="flex flex-1 flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        if (plan && phoneOk) onReview(plan, quantity);
      }}
    >
      <section className="space-y-3 rounded-2xl border border-border p-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="font-semibold">PINs</p>
            {plan ? (
              <p className="text-sm text-muted-foreground">{`${plan.name} · ${formatNaira(plan.amount)} each`}</p>
            ) : (
              <Skeleton className="mt-1 h-4 w-32" />
            )}
          </div>
          <div className="flex items-center gap-1" role="group" aria-label="Number of PINs">
            <Button
              type="button"
              variant="outline"
              size="icon"
              aria-label="One fewer"
              disabled={quantity <= 1}
              onClick={() => setQuantity((q) => Math.max(1, q - 1))}
            >
              <Minus className="size-4" />
            </Button>
            <span aria-live="polite" className="amount w-8 text-center font-display text-xl font-semibold">
              {quantity}
            </span>
            <Button
              type="button"
              variant="outline"
              size="icon"
              aria-label="One more"
              disabled={quantity >= BILLS.examMaxQuantity}
              onClick={() => setQuantity((q) => Math.min(BILLS.examMaxQuantity, q + 1))}
            >
              <Plus className="size-4" />
            </Button>
          </div>
        </div>
        {plan ? (
          <div className="flex items-baseline justify-between border-t border-border pt-3">
            <span className="text-sm text-muted-foreground">Total</span>
            <span className="amount font-display text-2xl font-semibold">{formatNaira(plan.amount * quantity)}</span>
          </div>
        ) : null}
      </section>

      <SmsPhoneField phone={smsPhone} onPhone={onSmsPhone} hint="The PINs are texted here and kept on your receipt." />

      <div className="mt-auto md:mt-2">
        <Button type="submit" size="lg" className="w-full" disabled={!plan || !phoneOk}>
          Review
        </Button>
      </div>
    </form>
  );
}

function JambForm({
  smsPhone,
  onSmsPhone,
  onReview,
}: {
  smsPhone: string;
  onSmsPhone: (phone: string) => void;
  onReview: (plan: PlanView, profile: string, holder: string) => void;
}) {
  const sandbox = useTestMode();
  const plans = useQuery(plansQuery(JAMB.id));
  const [code, setCode] = useState<string | null>(null);
  const plan = plans.data?.plans.find((p) => p.code === code) ?? plans.data?.plans[0] ?? null;
  const [profile, setProfile] = useState("");
  const { verify, result, retry } = useVerify(JAMB, profile, plan?.code);
  const phoneOk = useSmsPhoneValid(smsPhone);
  const ready = Boolean(plan && result?.holderName && phoneOk);

  return (
    <form
      className="flex flex-1 flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        if (ready && plan && result?.holderName) onReview(plan, profile, result.holderName);
      }}
    >
      <div role="radiogroup" onKeyDown={radioKeys} aria-label="PIN type" className="space-y-2">
        {plans.isError ? (
          <LoadError onRetry={() => plans.refetch()} retrying={plans.isFetching}>
            The JAMB PIN types didn’t load.
          </LoadError>
        ) : null}
        {plans.isPending
          ? Array.from({ length: 2 }, (_, i) => <Skeleton key={i} className="h-14 w-full rounded-2xl" />)
          : (plans.data?.plans ?? []).map((p) => {
              const active = plan?.code === p.code;
              return (
                <button
                  key={p.code}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  tabIndex={active || (!plan && p.code === plans.data?.plans[0]?.code) ? 0 : -1}
                  onClick={() => setCode(p.code)}
                  className={cn(
                    "flex w-full items-center gap-3 rounded-2xl border p-3 text-left transition-colors",
                    active ? "border-foreground bg-card" : "border-border hover:bg-muted",
                  )}
                >
                  <span
                    className={cn(
                      "grid size-5 shrink-0 place-items-center rounded-full border-2",
                      active ? "border-foreground" : "border-border",
                    )}
                  >
                    {active ? <span className="size-2.5 rounded-full bg-foreground" /> : null}
                  </span>
                  <span className="flex-1 font-semibold">{JAMB_TYPES[p.code] ?? p.name}</span>
                  <span className="amount font-semibold">{formatNaira(p.amount)}</span>
                </button>
              );
            })}
      </div>

      <NumberField
        label="JAMB profile code"
        value={profile}
        onChange={setProfile}
        placeholder="10 digits"
        maxDigits={BILLS.jambProfileDigits}
        helpLabel="How do I get it?"
        help={
          <p>
            Text <span className="font-semibold">NIN</span> followed by your NIN to <span className="font-semibold">55019</span>{" "}
            from the phone you’ll use for JAMB. JAMB replies with your 10-digit profile code.
          </p>
        }
      />

      {sandbox ? (
        <TestIds
          ids={[{ label: "Test profile", value: BILLS.sandboxIds.jambProfile }]}
          onPick={(id) => setProfile(id.value)}
        />
      ) : null}

      <VerifyCard
        service={JAMB}
        verify={verify}
        noun="profile"
        notFound="Check the code JAMB texted you. It has 10 digits."
        onRetry={retry}
      />

      {result ? (
        <SmsPhoneField phone={smsPhone} onPhone={onSmsPhone} hint="The PIN is texted here and kept on your receipt." />
      ) : null}

      <div className="mt-auto md:mt-2">
        <Button type="submit" size="lg" className="w-full" disabled={!ready}>
          Review
        </Button>
      </div>
    </form>
  );
}
