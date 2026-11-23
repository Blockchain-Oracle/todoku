import { ArrowRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";

import { BILLER_COUNT, Billers } from "@/components/landing/billers";
import { EscrowFlow } from "@/components/landing/escrow-flow";
import { Proof } from "@/components/landing/proof";
import { HeroDemo, type HeroNumbers } from "@/components/landing/hero-demo";
import { LiveStrip } from "@/components/landing/live-strip";
import { BuiltOnQie, Closing, Faq, HowSteps, QieBack, SectionHead, Shops } from "@/components/landing/sections";
import { DEMO_LINE, SCORECARD } from "@/config/constants";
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

const NO_NUMBERS: HeroNumbers = { deliverSeconds: null, refundSeconds: null, deliveredRate: null, qiePerNaira: null };

async function LiveHeroDemo() {
  await connection();
  const [s, rate, qie] = await Promise.all([
    scorecard().catch(() => null),
    currentRate("NGN").catch(() => null),
    qiePerUsd().catch(() => null),
  ]);
  return (
    <HeroDemo
      numbers={{
        deliverSeconds: s?.times.deliverP50 ?? null,
        refundSeconds: s?.times.refundP50 ?? null,
        deliveredRate: s?.totals.deliveredRate ?? null,
        qiePerNaira: rate && qie ? qie / rate.localPerUsd : null,
      }}
    />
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
      {/* Hero: the line and the actions on the left; on the right the product itself, paying one bill end to end
          (AppDebut's phone, Stash's glow, Tipline's halftone). The live feed runs under it. */}
      <section className="mx-auto w-full max-w-6xl px-5 pb-12 pt-8 sm:pt-12">
        <div className="grid items-center gap-12 lg:grid-cols-[1.12fr_0.88fr] lg:gap-4">
          <div className="space-y-7 lg:py-6">
            <p className="inline-flex items-center gap-2 rounded-full border border-border bg-card py-1 pl-1.5 pr-3 text-sm font-medium">
              <span className="grid size-5 place-items-center rounded-full bg-primary font-mono text-[10px] text-primary-foreground">届</span>
              Arrives, or comes back.
            </p>
            <h1 className="text-balance font-display text-[2.9rem] font-semibold leading-[0.94] tracking-[-0.05em] sm:text-[4rem] xl:text-[4.3rem]">
              Airtime, power and TV, paid in QIE.
              <span className="block text-second">Delivered, or refunded.</span>
            </h1>
            <p className="max-w-[30rem] text-pretty text-lg leading-relaxed text-muted-foreground">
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
              {[
                ["Billers", String(BILLER_COUNT)],
                ["Sign-up", "None"],
                ["Our fee", "₦0"],
              ].map(([k, v]) => (
                <div key={k}>
                  <dt className="font-mono text-[10.5px] uppercase tracking-[0.08em] text-muted-foreground">{k}</dt>
                  <dd className="font-display text-2xl font-semibold tracking-[-0.04em]">{v}</dd>
                </div>
              ))}
            </dl>
          </div>
          <Suspense fallback={<HeroDemo numbers={NO_NUMBERS} />}>
            <LiveHeroDemo />
          </Suspense>
        </div>
        <div className="mt-12">
          <Suspense fallback={null}>
            <LiveFeed />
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
