import { ArrowRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";

import { BILLER_COUNT, Billers } from "@/components/landing/billers";
import { EscrowFlow } from "@/components/landing/escrow-flow";
import { Proof } from "@/components/landing/proof";
import { ProofScene, ProofSceneSkeleton } from "@/components/landing/proof-scene";
import { BuiltOnQie, Closing, Faq, HowSteps, QieBack, SectionHead, Shops } from "@/components/landing/sections";
import { DEMO_LINE, SCORECARD } from "@/config/constants";
import { activeNetwork } from "@/server/chain/network";
import { escrowSnapshot, recentOutcomes } from "@/server/landing";
import { scorecard } from "@/server/scorecard";

/**
 * The landing page (S15, ui-revamp.md): what Todoku is in one line, then proof instead of promises. The hero's ledger,
 * the escrow card and the public record are read from the live database; the headline and sections render instantly
 * and the numbers stream in.
 */

export const metadata: Metadata = {
  title: { absolute: "Todoku · Airtime, power and TV, paid in QIE" },
  description:
    "Pay airtime, data, electricity, TV and exam PINs in Nigeria with QIE. An escrow on QIE holds each payment until the bill lands, and refunds it if it doesn't.",
};

// The two live reads are the only part of the landing that can fail. If the database is unreachable they stand down
// (the hero keeps its frame, the record points to the scorecard) rather than taking the whole page with them.

async function LiveProof() {
  await connection();
  const live = await Promise.all([recentOutcomes(), escrowSnapshot()]).catch(() => null);
  if (!live) return <ProofSceneSkeleton />;
  const [outcomes, escrow] = live;
  return <ProofScene outcomes={outcomes} escrow={escrow} network={activeNetwork()} />;
}

async function Record() {
  await connection();
  const s = await scorecard().catch(() => null);
  if (!s) {
    return (
      <Link href="/scorecard" className="block rounded-[32px] border border-border bg-card p-8 text-center font-semibold">
        See every number on the scorecard →
      </Link>
    );
  }
  return (
    <Proof
      n={{
        windowDays: s.windowDays,
        paid: s.totals.paid,
        deliveredRate: s.totals.deliveredRate,
        volumeLocal: s.totals.volumeLocal,
        deliverP50: s.times.deliverP50,
        refundP50: s.times.refundP50,
        matches: s.reconciliation.matches,
        referenceRefundHours: SCORECARD.referenceMedianRefundHours,
      }}
    />
  );
}

export default function Landing() {
  return (
    <>
      {/* Hero: Payrun's composition: the line runs the full width, the proof sits under it beside the actions. */}
      <section className="mx-auto w-full max-w-6xl space-y-10 px-5 pb-16 pt-10 sm:pt-14">
        <div className="space-y-6">
          <p className="inline-flex items-center gap-2 rounded-full border border-border bg-card py-1 pl-1.5 pr-3 text-sm font-medium">
            <span className="grid size-5 place-items-center rounded-full bg-primary font-mono text-[10px] text-primary-foreground">届</span>
            Arrives, or comes back.
          </p>
          <h1 className="max-w-[16ch] text-balance font-display text-[2.75rem] font-semibold leading-[0.95] tracking-[-0.05em] sm:max-w-none sm:text-7xl lg:text-[5.6rem]">
            Airtime, power and TV, paid in QIE.
            <span className="block text-second">Delivered, or refunded.</span>
          </h1>
        </div>
        <div className="grid gap-12 lg:grid-cols-[0.9fr_1.1fr] lg:items-start lg:gap-16">
          <div className="space-y-7 lg:pt-6">
            <p className="max-w-md text-pretty text-lg leading-relaxed text-muted-foreground">
              Pay from your own QIE wallet or through a local shop. An escrow on QIE holds each payment until the bill lands,
              and refunds it if it doesn&apos;t.
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <Link
                href="/app"
                className="inline-flex h-12 items-center gap-2 rounded-full bg-primary pl-6 pr-5 font-semibold text-primary-foreground transition-transform hover:scale-[1.02] active:scale-[0.98]"
              >
                Pay a bill <ArrowRight className="size-4" />
              </Link>
              <Link
                href="/app/try"
                className="inline-flex h-12 items-center gap-2 rounded-full border border-foreground/20 px-5 font-semibold transition-colors hover:bg-card"
              >
                Gift ₦{DEMO_LINE.amountLocal} and watch it land
              </Link>
            </div>
            <dl className="grid max-w-md grid-cols-3 gap-4 border-t border-border pt-5">
              <div>
                <dt className="font-mono text-[10.5px] uppercase tracking-[0.08em] text-muted-foreground">Billers</dt>
                <dd className="font-display text-2xl font-semibold tracking-[-0.04em]">{BILLER_COUNT}</dd>
              </div>
              <div>
                <dt className="font-mono text-[10.5px] uppercase tracking-[0.08em] text-muted-foreground">Sign-up</dt>
                <dd className="font-display text-2xl font-semibold tracking-[-0.04em]">None</dd>
              </div>
              <div>
                <dt className="font-mono text-[10.5px] uppercase tracking-[0.08em] text-muted-foreground">Our fee</dt>
                <dd className="font-display text-2xl font-semibold tracking-[-0.04em]">₦0</dd>
              </div>
            </dl>
          </div>
          <Suspense fallback={<ProofSceneSkeleton />}>
            <LiveProof />
          </Suspense>
        </div>
      </section>

      {/* Billers */}
      <section aria-label="Billers" className="pb-20">
        <Billers />
      </section>

      {/* [01] How it works */}
      <section id="how" className="mx-auto w-full max-w-6xl scroll-mt-24 space-y-12 px-5 pb-24">
        <SectionHead n="01" eyebrow="How the money moves" title="Your payment waits in the open." second="Not in someone's account.">
          <p>
            Most bill apps take your money first and ask questions later. Todoku puts it in an escrow contract on QIE, where
            anyone can see it held, released or sent back.
          </p>
        </SectionHead>
        <div className="rounded-[36px] bg-sand px-2 py-8 sm:px-8 sm:py-12">
          <EscrowFlow />
        </div>
        <HowSteps />
      </section>

      {/* [02] The record */}
      <section id="record" className="mx-auto w-full max-w-6xl scroll-mt-24 space-y-12 px-5 pb-24">
        <SectionHead n="02" eyebrow="The record is public" title="Don't take our word for it." second="Count it.">
          <p>Every bill paid on Todoku, delivered or refunded, counted from the escrow&apos;s own events. Updated every minute.</p>
        </SectionHead>
        <Suspense fallback={<div className="h-[30rem] rounded-[32px] bg-secondary" aria-hidden />}>
          <Record />
        </Suspense>
      </section>

      {/* [03] Shops */}
      <section id="shops" className="mx-auto w-full max-w-6xl scroll-mt-24 px-5 pb-24">
        <Shops />
      </section>

      {/* QIE back */}
      <section id="rewards" className="mx-auto w-full max-w-6xl scroll-mt-24 px-5 pb-24">
        <QieBack />
      </section>

      {/* Built on QIE */}
      <section id="qie" className="mx-auto w-full max-w-6xl scroll-mt-24 px-5 pb-24">
        <BuiltOnQie />
      </section>

      {/* FAQ */}
      <section id="faq" className="mx-auto w-full max-w-6xl scroll-mt-24 px-5 pb-24">
        <Faq />
      </section>

      <section className="mx-auto w-full max-w-6xl px-5">
        <Closing />
      </section>
    </>
  );
}
