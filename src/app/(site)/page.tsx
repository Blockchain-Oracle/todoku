import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";

import { Billers } from "@/components/landing/billers";
import { EscrowFlow } from "@/components/landing/escrow-flow";
import { Proof } from "@/components/landing/proof";
import { Hero } from "@/components/landing/hero";
import { LiveStrip } from "@/components/landing/live-strip";
import { BuiltOnQie, Closing, Drops, Faq, HowSteps, QieBack, SectionHead, Shops } from "@/components/landing/sections";
import { SCORECARD } from "@/config/constants";
import { activeNetwork } from "@/server/chain/network";
import { escrowSnapshot, recentOutcomes } from "@/server/landing";
import { currentRate } from "@/server/rates";
import { qiePerUsd } from "@/server/rates/qie";
import { scorecard } from "@/server/scorecard";

/**
 * The landing page (S15, ui-revamp.md): what Todoku is in one line, the product paying a bill beside it, then proof
 * instead of promises. The phone's times and record, the live strip and the public record are read from the
 * database; the headline and sections render instantly and the numbers stream in.
 */

export const metadata: Metadata = {
  title: { absolute: "Todoku · Airtime, power and TV, paid in QIE" },
  description:
    "Pay airtime, data, electricity, TV and exam PINs in Nigeria with QIE. An escrow on QIE holds each payment until the bill lands, and refunds it if it doesn't.",
};

// The live reads are the only part of the landing that can fail. If the database or QIEDEX is unreachable they
// stand down (the phone plays without numbers, the strip stays away, the record points to the scorecard) rather
// than taking the whole page with them.

async function LiveHero() {
  await connection();
  const [s, rate, qie] = await Promise.all([
    scorecard().catch(() => null),
    currentRate("NGN").catch(() => null),
    qiePerUsd().catch(() => null),
  ]);
  return (
    <Hero
      facts={{
        // qiePerUsd is QIE for one dollar, so one QIE is localPerUsd / qie naira.
        nairaPerQie: rate && qie ? rate.localPerUsd / qie : null,
        deliverSeconds: s?.times.deliverP50 ?? null,
        refundSeconds: s?.times.refundP50 ?? null,
        deliveredRate: s?.totals.deliveredRate ?? null,
      }}
    />
  );
}

/** Holds the hero's place (same panel, same height) for the moment its numbers take to read. */
function HeroFrame() {
  return (
    <div aria-hidden className="h-dvh min-h-[620px] p-2 lg:p-2.5">
      <div className="h-full rounded-[15px] bg-[var(--hero-night)]" />
    </div>
  );
}

async function LiveFeed() {
  await connection();
  const live = await Promise.all([recentOutcomes(), escrowSnapshot()]).catch(() => null);
  if (!live) return null;
  const [outcomes, escrow] = live;
  if (!outcomes.length && !escrow.heldOrders) return null;
  return <LiveStrip outcomes={outcomes} escrow={escrow} network={activeNetwork()} />;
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
      {/* Hero: 21st.dev clevision/fluxpay, retuned to Payday Paper; then the live feed from the escrow. */}
      <Suspense fallback={<HeroFrame />}>
        <LiveHero />
      </Suspense>
      <section aria-label="Live on QIE" className="mx-auto w-full max-w-6xl px-5 pb-12 pt-8">
        <Suspense fallback={null}>
          <LiveFeed />
        </Suspense>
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
      <section id="drops" className="mx-auto w-full max-w-6xl scroll-mt-24 px-5 pb-24">
        <Drops />
      </section>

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
