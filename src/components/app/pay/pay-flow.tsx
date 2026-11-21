"use client";

import { ArrowLeft } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useConnection } from "wagmi";

import { type NgNetwork, ngNetworkForPhone } from "@/config/services";

import { useConnectSheet } from "../connect-sheet";
import { AmountStep } from "./amount-step";
import { PhoneStep, serviceFor } from "./phone-step";
import { PlanStep } from "./plan-step";
import { type ReviewRequest, ReviewSheet } from "./review-sheet";

/**
 * Airtime and data: number → amount (airtime) or plan (data) → review sheet → pay. The order page takes over
 * from the moment the wallet returns the payment's hash.
 */

const TITLES = { airtime: "Airtime", data: "Data" } as const;

export type PhoneKind = keyof typeof TITLES;

export function PayFlow({ kind }: { kind: PhoneKind }) {
  const router = useRouter();
  const { status } = useConnection();
  const { open: openConnect } = useConnectSheet();

  const [step, setStep] = useState<"number" | "amount">("number");
  const [phone, setPhone] = useState("");
  const [manual, setManual] = useState<NgNetwork | null>(null);
  const [amount, setAmount] = useState("");
  const [review, setReview] = useState<ReviewRequest | null>(null);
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
    if (status !== "connected") {
      setPending(request);
      openConnect();
      return;
    }
    setReview(request);
  };

  const back = () => (step === "amount" ? setStep("number") : router.push("/app"));

  return (
    <div className="flex min-h-[calc(100dvh-7rem)] flex-col gap-5 pb-[env(safe-area-inset-bottom)] md:min-h-0">
      <header className="flex items-center gap-2 pt-1">
        <button
          type="button"
          onClick={back}
          aria-label="Back"
          className="-ml-2 grid size-10 place-items-center rounded-full transition-colors hover:bg-muted"
        >
          <ArrowLeft className="size-5" />
        </button>
        <h1 className="font-display text-3xl font-extrabold tracking-tight">{TITLES[kind]}</h1>
      </header>

      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={step}
          initial={{ opacity: 0, x: step === "amount" ? 24 : -24 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: step === "amount" ? -24 : 24 }}
          transition={{ duration: 0.18, ease: "easeOut" }}
          className="flex flex-1 flex-col"
        >
          {step === "number" || !service ? (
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
              phone={phone}
              amount={amount}
              onAmount={setAmount}
              onChangeRecipient={() => setStep("number")}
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
