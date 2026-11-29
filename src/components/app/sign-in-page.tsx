/* eslint-disable @next/next/no-img-element -- small local logos */
"use client";

import { useQuery } from "@tanstack/react-query";
import { ShieldCheck } from "lucide-react";
import Link from "next/link";

import { Wordmark } from "@/components/site/wordmark";

import { SignInOptions } from "./connect-sheet";
import { trialQuery } from "./wallet-queries";

/**
 * Sign in or create your account (NEAR Business's login, in a split page like Privy's): a passkey first, which makes
 * a Todoku wallet for you with Face ID or Touch ID, then any wallet you already have. Once you're in, the page you
 * asked for opens (the app shell renders this in its place). The right side says what you're signing in to.
 */

const BILLERS = ["mtn.png", "airtel.png", "glo.png", "disco/ikedc.png", "dstv.png", "waec.png"];

export function SignInPage() {
  const trial = useQuery(trialQuery());
  const free = Boolean(trial.data?.open);
  return (
    <div className="grid min-h-dvh lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <main id="main" className="flex flex-col px-5 py-6 sm:px-10">
        <Link href="/" aria-label="Todoku" className="w-fit">
          <Wordmark />
        </Link>
        <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center py-10">
          <h1 className="font-display text-[2rem] font-semibold leading-tight tracking-[-0.04em]">Sign in or create your account</h1>
          <p className="mt-2 text-muted-foreground">
            {free ? "Your first bill is on us. " : ""}Use a passkey for the easiest start, or connect a wallet.
          </p>
          <div className="mt-8">
            <SignInOptions onWallet={() => undefined} />
          </div>
        </div>
        <p className="text-center text-sm text-muted-foreground">
          Just looking?{" "}
          <Link href="/" className="font-semibold text-foreground underline-offset-4 hover:underline">
            See how it works
          </Link>
        </p>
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
              <img key={logo} src={`/logos/${logo}`} alt="" width={44} height={44} className="size-11 rounded-full bg-white object-contain p-1 ring-2 ring-ink" />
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
