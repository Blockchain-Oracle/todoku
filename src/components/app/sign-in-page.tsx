/* eslint-disable @next/next/no-img-element -- small local logos */
"use client";

import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Fingerprint, Gauge, ShieldCheck, Zap } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useState } from "react";

import { Wordmark } from "@/components/site/wordmark";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

import { SignInOptions } from "./connect-sheet";
import { trialQuery } from "./wallet-queries";

/**
 * Sign in or create your account (NEAR Business's login, in a split page like Privy's): a passkey first, which makes
 * a Todoku wallet for you with Face ID or Touch ID, then any wallet you already have. A switch at the top shows "How
 * it works" in the same place, for anyone still deciding (on phones it's the only pitch, since the ink side is
 * hidden). Once you're in, the page you asked for opens (the app shell renders this in its place).
 */

const BILLERS = ["mtn.png", "airtel.png", "glo.png", "disco/ikedc.png", "dstv.png", "waec.png"];

type View = "sign-in" | "how";

export function SignInPage() {
  const trial = useQuery(trialQuery());
  const free = Boolean(trial.data?.open);
  const [view, setView] = useState<View>("sign-in");
  return (
    <div className="grid min-h-dvh lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <main id="main" className="flex flex-col px-5 py-6 sm:px-10">
        <div className="flex items-center justify-between gap-3">
          <Link href="/" aria-label="Todoku" className="w-fit">
            <Wordmark />
          </Link>
          <Link href="/" className="text-sm font-semibold text-muted-foreground hover:text-foreground">
            todokupay.xyz
          </Link>
        </div>
        <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center py-10">
          <div role="tablist" aria-label="Sign in or see how it works" className="mb-8 grid grid-cols-2 rounded-full bg-muted p-1">
            {(
              [
                ["sign-in", "Sign in"],
                ["how", "How it works"],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                role="tab"
                aria-selected={view === value}
                onClick={() => setView(value)}
                className={cn(
                  "relative h-11 rounded-full text-[15px] font-semibold transition-colors",
                  view === value ? "text-background" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {view === value ? (
                  <motion.span
                    layoutId="signin-tab"
                    transition={{ type: "spring", stiffness: 500, damping: 38 }}
                    className="absolute inset-0 rounded-full bg-foreground"
                  />
                ) : null}
                <span className="relative">{label}</span>
              </button>
            ))}
          </div>

          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={view}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.2 }}
            >
              {view === "sign-in" ? (
                <>
                  <h1 className="font-display text-[2rem] font-semibold leading-tight tracking-[-0.04em]">Sign in or create your account</h1>
                  <p className="mt-2 text-muted-foreground">
                    {free ? "Your first bill is on us. " : ""}Your passkey, a guest account in one tap, or a wallet you already have.
                  </p>
                  <div className="mt-8">
                    <SignInOptions onWallet={() => undefined} />
                  </div>
                </>
              ) : (
                <HowItWorks free={free} onStart={() => setView("sign-in")} />
              )}
            </motion.div>
          </AnimatePresence>
        </div>
        <p className="text-center text-xs text-muted-foreground">Pay Nigerian bills with QIE · QIE mainnet</p>
      </main>

      <aside className="relative hidden overflow-hidden bg-ink p-12 text-ink-foreground lg:flex lg:flex-col lg:justify-between">
        <div aria-hidden className="pointer-events-none absolute -right-32 -top-32 size-[520px] rounded-full bg-live/25 blur-[120px]" />
        <p className="relative font-mono text-[11px] uppercase tracking-[0.12em] text-ink-foreground/60">Pay Nigerian bills with QIE</p>
        <div className="relative space-y-6">
          <p className="font-display text-5xl font-semibold leading-[1.02] tracking-[-0.05em]">
            Delivered,
            <br />
            <span className="text-ink-foreground/50">or your money back.</span>
          </p>
          <div className="flex -space-x-2">
            {BILLERS.map((logo) => (
              <img
                key={logo}
                src={`/logos/${logo}`}
                alt=""
                width={44}
                height={44}
                className="size-11 rounded-full bg-white object-contain p-1 ring-2 ring-ink"
              />
            ))}
          </div>
          <ul className="space-y-3 text-sm text-ink-foreground/75">
            <li className="flex gap-2.5">
              <ShieldCheck className="mt-0.5 size-4 shrink-0 text-live" />
              Your payment waits in an escrow contract on QIE mainnet until the bill arrives.
            </li>
            <li className="flex gap-2.5">
              <ShieldCheck className="mt-0.5 size-4 shrink-0 text-live" />
              If it fails, it comes back by itself. Todoku never holds your money.
            </li>
          </ul>
        </div>
        <p className="relative text-sm text-ink-foreground/50">Airtime · Data · Electricity · TV · Exam PINs</p>
      </aside>
    </div>
  );
}

const STEPS = [
  {
    icon: Fingerprint,
    title: "Make an account with Face ID",
    body: "A passkey makes a Todoku wallet for you. No seed phrase, nothing to install. Or connect the wallet you have.",
  },
  {
    icon: Zap,
    title: "Pick a bill, pay with QIE",
    body: "Airtime, data, power, TV or exam PINs. The provider checks the price and QIE’s oracle checks the rate; you sign once.",
  },
  {
    icon: ShieldCheck,
    title: "Delivered, or it comes back",
    body: "Your QIE waits in an escrow on QIE mainnet. It’s released only when the bill arrives; if it fails, it returns by itself.",
  },
];

function HowItWorks({ free, onStart }: { free: boolean; onStart: () => void }) {
  return (
    <div>
      <h1 className="font-display text-[2rem] font-semibold leading-tight tracking-[-0.04em]">A bill paid in three steps</h1>
      <ol className="relative mt-7 space-y-6">
        <span aria-hidden className="absolute bottom-5 left-5 top-5 w-px bg-border" />
        {STEPS.map(({ icon: Icon, title, body }, i) => (
          <li key={title} className="relative flex gap-4">
            <span className="relative grid size-10 shrink-0 place-items-center rounded-full bg-foreground text-background">
              <Icon className="size-[18px]" />
              <span className="absolute -right-1 -top-1 grid size-5 place-items-center rounded-full bg-live font-mono text-[10px] font-bold text-white">
                {i + 1}
              </span>
            </span>
            <span className="pt-0.5">
              <span className="block font-semibold">{title}</span>
              <span className="mt-0.5 block text-sm text-muted-foreground">{body}</span>
            </span>
          </li>
        ))}
      </ol>
      {free ? (
        <p className="mt-7 rounded-2xl bg-butter/70 px-4 py-3 text-sm">
          <span className="font-semibold">Your first bill is on us:</span> ₦100 of airtime or data, paid through the real escrow.
        </p>
      ) : null}
      <div className="mt-7 flex flex-wrap items-center gap-3">
        <Button size="lg" onClick={onStart}>
          Get started <ArrowRight className="size-4" />
        </Button>
        <Link href="/scorecard" className="inline-flex items-center gap-1.5 text-sm font-semibold text-muted-foreground hover:text-foreground">
          <Gauge className="size-4" /> Every bill, counted in public
        </Link>
      </div>
    </div>
  );
}
