"use client";

import { useQuery } from "@tanstack/react-query";
import { AnimatePresence, motion } from "motion/react";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";

import { type NgNetwork, ngNetworkForPhone } from "@/config/services";
import { isAskMode } from "@/hooks/use-ask-mode";
import { useConnection } from "@/hooks/use-connection";
import { useWalletSession } from "@/hooks/use-wallet-session";
import { useStepFocus } from "@/hooks/use-step-focus";
import { useStepParam } from "@/hooks/use-step-param";
import { abroadQuery, prefillQuery } from "@/lib/query-keys";
import type { Prefill } from "@/server/beneficiaries";

import { useConnectSheet } from "../connect-sheet";
import { SignInCard } from "../sign-in-card";
import { AbroadAirtime, CountrySwitch } from "./abroad-airtime";
import { AmountStep } from "./amount-step";
import { NETWORKS, PhoneStep, serviceFor } from "./phone-step";
import { PayHeader } from "./pay-header";
import { useSaleHome } from "./sale-mode";
import { PlanStep } from "./plan-step";
import { RecipientLine } from "./recipient-line";
import { type ReviewRequest, ReviewSheet } from "./review-sheet";

/**
 * Airtime and data: number → amount (airtime) or plan (data) → review sheet → pay. The order page takes over
 * from the moment the wallet returns the payment's hash.
 */

const TITLES = { airtime: "Airtime", data: "Data" } as const;
/** In the URL (?step=amount), so the phone's back gesture goes back a step. */
const STEPS = ["number", "amount"] as const;

export type PhoneKind = keyof typeof TITLES;

export function PayFlow({ kind }: { kind: PhoneKind }) {
  const router = useRouter();
  const home = useSaleHome();
  const { status } = useConnection();
  const { open: openConnect } = useConnectSheet();

  const [step, setStep] = useStepParam(STEPS);
  const stepFocus = useStepFocus();
  const [phone, setPhone] = useState("");
  const [manual, setManual] = useState<NgNetwork | null>(null);
  const [amount, setAmount] = useState("");
  const [review, setReview] = useState<ReviewRequest | null>(null);
  // Airtime abroad (S14): Kenya and Ghana, once Fonbnk is open on this deployment.
  const [country, setCountry] = useState<"NG" | "KE" | "GH">("NG");
  const abroad = useQuery({ ...abroadQuery(), enabled: kind === "airtime" });
  const abroadCountries = abroad.data?.open ? abroad.data.countries : [];
  const abroadCountry = abroadCountries.find((c) => c.code === country) ?? null;
  // Picked before connecting: the review opens by itself once the wallet is connected.
  const [pending, setPending] = useState<ReviewRequest | null>(null);
  const shownReview = review ?? (status === "connected" ? pending : null);

  const detected = ngNetworkForPhone(phone);
  const network = manual ?? detected;
  const service = serviceFor(kind, network);

  const onPhone = (next: string) => {
    // A different prefix is a different number: drop a network the user picked for the old one.
    if (next.slice(0, 4) !== phone.slice(0, 4)) setManual(null);
    setPhone(next);
  };

  const openReview = (request: ReviewRequest) => {
    // Asking someone else to pay (C16) needs no wallet.
    if (isAskMode()) {
      setReview({ ...request, ask: true });
      return;
    }
    if (status !== "connected") {
      setPending(request);
      openConnect();
      return;
    }
    setReview(request);
  };

  const back = () => (step === "amount" ? setStep("number") : router.push(home));

  // "Buy again" or a saved recipient: start with that number on its network, at the amount or plan step.
  const applyPrefill = (prefill: Prefill) => {
    const network = networkOf(prefill.serviceId);
    setPhone(prefill.recipient);
    setManual(network);
    if (network && serviceFor(kind, network)) setStep("amount");
  };

  return (
    <div className="flex min-h-[calc(100dvh-7rem)] flex-col gap-5 pb-[env(safe-area-inset-bottom)] md:min-h-0">
      <PayHeader title={TITLES[kind]} onBack={back} />

      {/* The URL is read in the browser only; the static page renders without it. */}
      <Suspense fallback={null}>
        <PrefillFromUrl onPrefill={applyPrefill} />
      </Suspense>

      {abroadCountries.length > 0 && step === "number" ? (
        <CountrySwitch value={country} countries={abroadCountries} onChange={setCountry} />
      ) : null}

      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={abroadCountry ? `abroad-${abroadCountry.code}` : step}
          ref={stepFocus}
          tabIndex={-1}
          role="group"
          aria-label={step === "amount" ? (kind === "airtime" ? "Amount" : "Plan") : "Number"}
          initial={{ opacity: 0, x: step === "amount" ? 24 : -24 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: step === "amount" ? -24 : 24 }}
          transition={{ duration: 0.18, ease: "easeOut" }}
          className="flex flex-1 flex-col outline-none"
        >
          {abroadCountry ? (
            <AbroadAirtime country={abroadCountry} onReview={openReview} />
          ) : step === "number" || !service ? (
            <PhoneStep
              kind={kind}
              phone={phone}
              onPhone={onPhone}
              network={network}
              detected={detected}
              onNetwork={setManual}
              onContinue={() => setStep("amount")}
            />
          ) : kind === "airtime" ? (
            <AmountStep
              service={service}
              recipient={<RecipientLine service={service} phone={phone} onChange={() => setStep("number")} />}
              amount={amount}
              onAmount={setAmount}
              onReview={() => openReview({ service, phone, amountLocal: Number(amount) })}
            />
          ) : (
            <PlanStep
              service={service}
              phone={phone}
              onChangeRecipient={() => setStep("number")}
              onPick={(plan) => openReview({ service, phone, plan })}
            />
          )}
        </motion.div>
      </AnimatePresence>

      <ReviewSheet
        request={shownReview}
        onOpenChange={(open) => {
          if (open) return;
          setReview(null);
          setPending(null);
        }}
      />
    </div>
  );
}

/** `ng-airtime-mtn` → `mtn`. */
function networkOf(serviceId: string): NgNetwork | null {
  const network = serviceId.split("-").slice(2).join("-");
  return (NETWORKS as readonly string[]).includes(network) ? (network as NgNetwork) : null;
}

/** "Buy again" (`?again=`) or a saved recipient (`?saved=`): asks for the number once the wallet is signed in. */
export function PrefillFromUrl({ onPrefill }: { onPrefill: (prefill: Prefill) => void }) {
  const params = useSearchParams();
  const source = { again: params.get("again"), saved: params.get("saved") };
  const { address } = useConnection();
  const session = useWalletSession();
  const prefill = useQuery(prefillQuery(source, Boolean(address) && session.signedIn));
  const applied = useRef(false);

  useEffect(() => {
    if (prefill.data && !applied.current) {
      applied.current = true;
      onPrefill(prefill.data);
    }
  }, [prefill.data, onPrefill]);

  if (!(source.again || source.saved) || !address || session.loading || session.signedIn) return null;
  return <SignInCard compact title="Use the same number?" body="Sign in to fill it in. No fee." />;
}
