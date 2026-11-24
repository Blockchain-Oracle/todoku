import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";

import { Anywhere } from "@/components/landing/anywhere";
import { Head, Section } from "@/components/landing/frame";
import { Hero, HeroStatsFallback, heroStats } from "@/components/landing/hero";
import { HeroShowcase, type ShowcaseItem, type ShowcaseKind } from "@/components/landing/hero-showcase";
import { Moments } from "@/components/landing/moments";
import { PayWindow } from "@/components/landing/pay-window";
import { BuiltOnQie, Drops, Faq, How, RecordSection, Rewards, Shops, Statement } from "@/components/landing/sections";
import { FluxPayStats } from "@/components/ui/fluxpay";
import { SCORECARD } from "@/config/constants";
import { SERVICES, serviceById } from "@/config/services";
import { formatDuration, formatNaira } from "@/lib/format";
import { recentOutcomes } from "@/server/landing";
import { currentRate } from "@/server/rates";
import { qiePerUsd } from "@/server/rates/qie";
import { scorecard } from "@/server/scorecard";


/**
 * The landing page (S15; tasteskill 2.5 software plan, ui-revamp.md): the hero says what Todoku is and shows a bill
 * going through; then the product itself in a window, how the money moves, the promise, the ways in for shops and
 * groups, the public record, QIE back, the QIE parts, and the questions. Every section is one screen at 1440x900.
 * The words render at once; today's price, the scorecard and the bills that just finished stream in, and if the
 * database or QIEDEX is unreachable those slots stand down instead of taking the page with them.
 */

export const metadata: Metadata = {
  title: { absolute: "Todoku · Nigerian airtime, data, power and TV, paid with QIE" },
  description:
    "Buy Nigerian airtime, data, electricity, TV and exam PINs with QIE. An escrow on QIE holds each payment until the bill arrives, and refunds it if it doesn’t.",
};

// Each Nigerian biller once: data is sold by the same four networks as airtime (4 networks, 12 DisCos, 4 TV, 2 exams).
const BILLERS = SERVICES.filter((s) => s.country === "NG" && s.kind !== "data").length;

async function nairaPerQie(): Promise<number | null> {
  const [rate, qie] = await Promise.all([currentRate("NGN").catch(() => null), qiePerUsd().catch(() => null)]);
  // qiePerUsd is QIE for one dollar, so one QIE is localPerUsd / qie naira.
  return rate && qie ? rate.localPerUsd / qie : null;
}

function qieText(naira: number, perQie: number | null): string | null {
  if (!perQie) return null;
  const n = naira / perQie;
  return `${n.toLocaleString("en-NG", { maximumFractionDigits: n < 10 ? 2 : 1 })} QIE`;
}

async function RateBadge() {
  await connection();
  const perQie = await nairaPerQie();
  if (!perQie) return <>Built on QIE</>;
  return <>1 QIE = {formatNaira(perQie, { kobo: perQie < 100 })} today</>;
}

async function LiveStats() {
  await connection();
  const s = await scorecard().catch(() => null);
  return (
    <FluxPayStats
      stats={heroStats({
        billers: BILLERS,
        deliveredRate: s?.totals.deliveredRate ?? null,
        refundSeconds: s?.times.refundP50 ?? null,
        windowDays: s?.windowDays ?? null,
      })}
    />
  );
}

const KIND_WORD: Record<ShowcaseKind, string> = { airtime: "airtime", data: "data", electricity: "token", tv: "subscription", exam: "PIN" };

/** Quotes when nothing has finished yet: real billers, round amounts, today's price. */
const QUOTES: { serviceId: string; naira: number }[] = [
  { serviceId: "ng-airtime-mtn", naira: 1_000 },
  { serviceId: "ng-power-ikedc", naira: 5_000 },
  { serviceId: "ng-data-airtel", naira: 1_500 },
  { serviceId: "ng-tv-dstv", naira: 10_000 },
];

async function LiveShowcase() {
  await connection();
  const [outcomes, perQie] = await Promise.all([recentOutcomes().catch(() => []), nairaPerQie()]);
  // One bill per kind, newest first, so the tiles take turns.
  const seen = new Set<string>();
  const real: ShowcaseItem[] = [];
  for (const o of outcomes) {
    if (seen.has(o.service.kind) || real.length >= 4) continue;
    seen.add(o.service.kind);
    real.push({
      kind: o.service.kind as ShowcaseKind,
      logo: o.service.logo,
      title: `${formatNaira(o.amountLocal)} ${o.service.name} ${KIND_WORD[o.service.kind as ShowcaseKind] ?? ""}`.trim(),
      outcome: o.outcome,
      took: o.seconds !== null ? `in ${formatDuration(o.seconds)}` : "",
      qie: null,
    });
  }
  const items: ShowcaseItem[] = real.length
    ? real
    : QUOTES.flatMap(({ serviceId, naira }) => {
        const s = serviceById(serviceId);
        if (!s) return [];
        return [{ kind: s.kind, logo: s.logo, title: `${formatNaira(naira)} ${s.name} ${KIND_WORD[s.kind]}`, outcome: null, took: "", qie: qieText(naira, perQie) }];
      });
  return <HeroShowcase items={items} />;
}

async function LivePayWindow() {
  await connection();
  return <PayWindow nairaPerQie={await nairaPerQie()} />;
}

async function LiveRecord() {
  await connection();
  const [s, outcomes] = await Promise.all([scorecard().catch(() => null), recentOutcomes().catch(() => null)]);
  // Read once per request, after connection(): the "3 min ago" times are relative to this response.
  const now = new Date().getTime();
  return (
    <RecordSection
      now={now}
      outcomes={outcomes}
      numbers={
        s
          ? {
              windowDays: s.windowDays,
              paid: s.totals.paid,
              deliveredRate: s.totals.deliveredRate,
              deliverP50: s.times.deliverP50,
              refundP50: s.times.refundP50,
              matches: s.reconciliation.matches,
              referenceRefundHours: SCORECARD.referenceMedianRefundHours,
            }
          : null
      }
    />
  );
}

export default function Landing() {
  return (
    <>
      {/* The hero enters once on load (tasteskill motion: html.m-enter marks a page whose hero plays its entrance). */}
      <script dangerouslySetInnerHTML={{ __html: "document.documentElement.classList.add('m-enter')" }} />
      <Hero
        badge={
          <Suspense fallback="Built on QIE">
            <RateBadge />
          </Suspense>
        }
        showcase={
          <Suspense fallback={<HeroShowcase items={[]} />}>
            <LiveShowcase />
          </Suspense>
        }
        shelf={
          <Suspense fallback={<HeroStatsFallback billers={BILLERS} />}>
            <LiveStats />
          </Suspense>
        }
      />

      <Section id="pay" phoneScreens={2}>
        <Head title="Every bill you pay in Nigeria, in one QIE wallet.">
          <p>
            {`${BILLERS} billers: the four networks, 12 DisCos, the TV providers and the exam boards. Pick one, and the price shows in QIE before you pay.`}
          </p>
        </Head>
        <Suspense fallback={<PayWindow nairaPerQie={null} />}>
          <LivePayWindow />
        </Suspense>
      </Section>

      <How />
      <Statement />
      <Shops />
      <Drops />
      <Anywhere />
      <Suspense fallback={<RecordSection numbers={null} outcomes={null} now={0} />}>
        <LiveRecord />
      </Suspense>
      <Rewards />
      <BuiltOnQie />
      <Faq />
      <Moments />
    </>
  );
}
