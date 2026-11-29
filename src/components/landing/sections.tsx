import {
  ArrowRight,
  ArrowUpRight,
  BadgeCheck,
  Check,
  Copy,
  Gem,
  Layers,
  LifeBuoy,
  PenLine,
  Plus,
  Printer,
  QrCode,
  RotateCcw,
  Smartphone,
  Store,
  Tv,
  Users,
  Wifi,
  Zap,
} from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { OperatorLogo } from "@/components/app/pay/operator-logo";
import { QIE_NETWORKS } from "@/config/chain";
import { clientEnv } from "@/config/env";
import { AGENT, DEMO_LINE, DROP, LIMITS, REWARDS } from "@/config/constants";
import { serviceById } from "@/config/services";
import { formatDuration, formatNaira, formatPercent } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { Outcome } from "@/server/landing";

import { EscrowFlow } from "./escrow-flow";
import { Head, Section } from "./frame";
import { QieHub } from "./qie-hub";

/**
 * The landing page's sections after the hero and the pay window (what it does, show it,
 * prove it, then the other ways in). Every figure is computed from the constants the app charges with or read from the
 * database; there are no invented orders, shops or people. Each section is one screen at 1440x900, its two columns on
 * the page's one split line (column 7), and every product picture is marked as a drawn mock (data-ui).
 */

const mtn = serviceById("ng-airtime-mtn")!;
const earnedOn1000 = 1000 * mtn.commission;
const agentKeeps = Math.floor(earnedOn1000 * AGENT.discountShare * 100) / 100;
const pct = (share: number) => `${Math.round(share * 100)}%`;
const kobo = (n: number) => formatNaira(n, { kobo: !Number.isInteger(n) });

/** A card that holds a piece of the product: white, rounded, one border. */
const MOCK = "rounded-[28px] border border-border bg-card p-5 sm:p-6";

function Point({
  icon: Icon,
  title,
  children,
}: {
  icon: typeof Store;
  title: string;
  children: ReactNode;
}) {
  return (
    <li className="flex gap-3.5">
      <span className="grid size-10 shrink-0 place-items-center rounded-full bg-card">
        <Icon className="size-[18px]" />
      </span>
      <div>
        <h3 className="text-[17px] font-semibold tracking-[-0.015em]">
          {title}
        </h3>
        <p className="mt-0.5 text-base leading-relaxed text-body">{children}</p>
      </div>
    </li>
  );
}

// ── How the money moves ──────────────────────────────────────────────────────────────────────────

export function How() {
  const steps = [
    {
      title: "Pay in QIE",
      body: "One signature. QIEDEX swaps it into the exact QUSDC the bill costs.",
    },
    {
      title: "Held on QIE",
      body: "The escrow only pays Todoku once the bill arrives. Otherwise it refunds you.",
    },
    {
      title: "Delivered, or refunded",
      body: "A failed bill comes back. After 24 hours you can also take it back yourself.",
    },
  ];
  return (
    <Section id="how" phoneScreens={2}>
      <Head title="Your money waits in an escrow on QIE, not in our account.">
        <p>
          It runs on QIE mainnet, where anyone can watch each payment held, then
          released once the bill arrives, or sent back to you.{" "}
          {clientEnv.NEXT_PUBLIC_ESCROW_ADDRESS ? (
            <a
              href={`https://mainnet.qie.digital/address/${clientEnv.NEXT_PUBLIC_ESCROW_ADDRESS}`}
              target="_blank"
              rel="noreferrer"
              className="font-semibold text-foreground underline-offset-4 hover:underline"
            >
              See the contract
            </a>
          ) : null}
        </p>
      </Head>
      <div className="mt-10 grid flex-1 items-start gap-8 lg:mt-12 lg:grid-cols-12 lg:gap-6">
        <div className="grid gap-8 lg:col-span-6">
          <ol className="grid gap-8">
            {steps.map((step, i) => (
              <li
                key={step.title}
                className="grid grid-cols-[2.5rem_1fr] gap-x-4"
              >
                <span className="amount grid size-10 place-items-center rounded-full bg-primary text-sm font-semibold text-primary-foreground">
                  {i + 1}
                </span>
                <div>
                  <h3 className="text-xl font-semibold tracking-[-0.02em]">
                    {step.title}
                  </h3>
                  <p className="mt-1 text-base leading-relaxed text-body">
                    {step.body}
                  </p>
                </div>
              </li>
            ))}
          </ol>
          <Link
            href="/scorecard"
            className="flex items-center gap-2 font-semibold"
          >
            <span className="lp-link">
              See every release and refund on the scorecard
            </span>
            <ArrowRight className="size-4" />
          </Link>
        </div>
        <div
          data-diagram
          className="grid h-full min-h-[22rem] place-items-center rounded-[28px] border border-border bg-card px-2 py-8 sm:px-6 sm:max-lg:min-h-0 sm:max-lg:py-4 lg:col-span-6"
        >
          <EscrowFlow />
        </div>
      </div>
    </Section>
  );
}

// ── For shops (sand band; dealt moment: line-carries-colour) ─────────────────────────────────────

export function Shops({ bare = false }: { bare?: boolean } = {}) {
  return (
    <Section
      id="shops"
      ground="surface"
      moment="line-carries-colour"
      momentOpts={{ from: "base" }}
      phoneScreens={2}
      bare={bare}
    >
      <Head title="Sell airtime and bills to people who pay cash.">
        <p>
          Your customer pays you cash. You pay in QIE at the agent price and
          keep the difference.
        </p>
      </Head>
      <div className="mt-10 flex flex-1 flex-col justify-between gap-10 lg:mt-12 lg:grid lg:grid-cols-12 lg:items-start lg:justify-normal lg:gap-6">
        <div className="flex flex-col gap-8 lg:col-span-6">
          <ul className="grid gap-5">
            <Point icon={BadgeCheck} title="Open with your QIE ID">
              A verified QIE ID or a paid .qie name opens your shop.
            </Point>
            <Point icon={Printer} title="Receipts with your shop’s name">
              {`Printed on ${AGENT.printWidthsMm.join(" or ")} mm paper, with the token and a QR.`}
            </Point>
            <Point
              icon={Layers}
              title={`Bulk sales: ${LIMITS.maxBulkLines} numbers, one payment`}
            >
              For offices and families, each number with its own status.
            </Point>
          </ul>
          <Link href="/app/agent" className="lp-btn lp-btn-primary self-start">
            Open your shop <ArrowRight className="size-4" />
          </Link>
        </div>

        {/* The agent's sale, priced with the real agent share, and the shop's own page */}
        <div className="grid gap-4 lg:col-span-6">
          <div
            data-ui
            className={cn(MOCK, "shadow-[0_30px_60px_-40px_rgb(22_22_23/0.4)]")}
          >
            <h3 className="font-semibold">Sell to a walk-in customer</h3>
            <div className="mt-4 flex items-center gap-3 rounded-2xl bg-muted px-4 py-3">
              <OperatorLogo
                name={mtn.name}
                logo={mtn.logo}
                className="size-9"
              />
              <p className="font-semibold">
                <span translate="no">MTN</span> airtime
              </p>
              <p className="amount ml-auto font-display text-xl font-semibold tracking-[-0.03em]">
                ₦1,000
              </p>
            </div>
            <dl className="mt-2 divide-y divide-border text-base">
              <div className="flex justify-between gap-4 py-3">
                <dt className="text-body">Customer gives you</dt>
                <dd className="amount font-semibold">₦1,000 cash</dd>
              </div>
              <div className="flex justify-between gap-4 py-3">
                <dt className="text-body">You pay, in QIE</dt>
                <dd className="amount font-semibold">
                  {kobo(1000 - agentKeeps)}
                </dd>
              </div>
              <div className="flex items-baseline justify-between gap-4 py-3">
                <dt className="font-semibold">You keep</dt>
                <dd className="amount font-display text-xl font-semibold tracking-[-0.03em] text-success-ink">
                  {kobo(agentKeeps)}
                </dd>
              </div>
            </dl>
          </div>
          <div data-ui className={cn(MOCK, "sm:max-lg:hidden")}>
            <div className="flex items-center gap-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground">
                <Store className="size-[18px]" />
              </span>
              <div className="min-w-0">
                <h3 className="font-semibold">Your own shop page</h3>
                <p className="text-sm text-muted-foreground">{`${pct(AGENT.shopShare)} of what Todoku earns on bills paid there`}</p>
              </div>
            </div>
            <div className="mt-4 grid grid-cols-4 gap-2">
              {[
                { icon: Smartphone, label: "Airtime" },
                { icon: Wifi, label: "Data" },
                { icon: Zap, label: "Power" },
                { icon: Tv, label: "TV" },
              ].map(({ icon: Icon, label }) => (
                <span
                  key={label}
                  className="flex flex-col items-center gap-1.5 rounded-2xl bg-muted py-3 text-sm font-semibold"
                >
                  <Icon className="size-[18px]" />
                  {label}
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>
    </Section>
  );
}

// ── Drops (sand band) ────────────────────────────────────────────────────────────────────────────

function StepCard({
  n,
  title,
  body,
  children,
}: {
  n: number;
  title: string;
  body: string;
  children: ReactNode;
}) {
  return (
    <li className="flex flex-col gap-5 rounded-[28px] bg-card p-5 sm:p-6">
      <div>
        <p className="lp-label">Step {n}</p>
        <h3 className="mt-1 text-xl font-semibold tracking-[-0.02em]">
          {title}
        </h3>
        <p className="mt-1 text-base leading-relaxed text-body">{body}</p>
      </div>
      <div data-ui className="flex-1 rounded-2xl border border-border p-4">
        {children}
      </div>
    </li>
  );
}

export function Drops({ bare = false }: { bare?: boolean } = {}) {
  return (
    <Section id="drops" ground="surface" phoneScreens={2} bare={bare}>
      <Head title="Gift airtime to a whole group, paid once in QIE.">
        <p>
          Share one link. Everyone claims their own airtime, and what nobody
          claims comes back to you.
        </p>
      </Head>
      <ol className="mt-10 grid flex-1 gap-4 md:grid-cols-3 lg:mt-12 lg:gap-6">
        <StepCard
          n={1}
          title="Fund it once"
          body="Pick the amount and how many people."
        >
          <dl className="grid h-full grid-cols-2 content-center gap-x-3 gap-y-6 text-[15px]">
            <div>
              <dt className="lp-label">Each person</dt>
              <dd className="amount mt-0.5 font-semibold">{`${formatNaira(DROP.minPerClaimLocal)} to ${formatNaira(DROP.maxPerClaimLocal)}`}</dd>
            </div>
            <div>
              <dt className="lp-label">People</dt>
              <dd className="amount mt-0.5 font-semibold">{`Up to ${DROP.maxClaims}`}</dd>
            </div>
            <div>
              <dt className="lp-label">Runs for</dt>
              <dd className="mt-0.5 font-semibold">{`${DROP.offeredHours[0]} hours to ${DROP.maxDays} days`}</dd>
            </div>
            <div>
              <dt className="lp-label">Who can claim</dt>
              <dd className="mt-0.5 font-semibold">Anyone, or verified QIE IDs</dd>
            </div>
          </dl>
        </StepCard>
        <StepCard
          n={2}
          title="Share one link"
          body="In a group chat, or as a QR code in the room."
        >
          <div className="flex h-full flex-col items-center justify-center gap-4">
            <QrCode aria-hidden className="size-28" strokeWidth={1.2} />
            <div className="flex w-full items-center gap-2 rounded-full bg-muted py-1.5 pl-4 pr-1.5">
              <p
                translate="no"
                className="min-w-0 flex-1 truncate font-mono text-[13px]"
              >
                todoku · /d/…
              </p>
              <span className="flex h-9 items-center gap-1.5 rounded-full bg-card px-3 text-sm font-semibold">
                <Copy className="size-3.5" /> Copy
              </span>
            </div>
          </div>
        </StepCard>
        <StepCard
          n={3}
          title="Each person claims"
          body="Their own number and one wallet signature. No gas, no sign-up."
        >
          <div className="flex h-full flex-col justify-center">
            <div className="mb-4 flex -space-x-1.5">
              {["mtn", "airtel", "glo", "9mobile"].map((n) => (
                <OperatorLogo
                  key={n}
                  name={n}
                  logo={`${n}.png`}
                  className="size-8 ring-2 ring-card"
                />
              ))}
            </div>
            <p className="lp-label">Their number</p>
            <p className="mt-1 flex h-12 items-center rounded-xl border border-border px-3 text-[15px] text-muted-foreground">
              Phone number
            </p>
            <p className="mt-3 flex h-12 items-center justify-center gap-2 rounded-full bg-primary text-[15px] font-semibold text-primary-foreground">
              <PenLine className="size-4" /> Claim with a signature
            </p>
          </div>
        </StepCard>
      </ol>
      <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-3">
        <Link href="/app/drops/new" className="lp-btn lp-btn-primary">
          Start a drop <ArrowRight className="size-4" />
        </Link>
        <p className="flex items-center gap-2 text-base text-body">
          <Users className="size-4" /> One claim per number and per wallet
        </p>
      </div>
    </Section>
  );
}

// ── The public record ────────────────────────────────────────────────────────────────────────────

export interface RecordNumbers {
  windowDays: number;
  paid: number;
  deliveredRate: number | null;
  deliverP50: number | null;
  refundP50: number | null;
  refundP90: number | null;
  matches: boolean;
}

function ago(iso: string, now: number): string {
  const s = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  if (s < 60) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h} h ago`;
  return `${Math.round(h / 24)} days ago`;
}

const KIND_WORD: Record<string, string> = {
  airtime: "airtime",
  data: "data",
  electricity: "token",
  tv: "subscription",
  exam: "PIN",
};

export function RecordSection({
  numbers,
  outcomes,
  now,
}: {
  numbers: RecordNumbers | null;
  outcomes: Outcome[] | null;
  now: number;
}) {
  const rows: { label: string; value: string; note?: string }[] = numbers
    ? [
        {
          label: "Bills paid",
          value: numbers.paid.toLocaleString("en-NG"),
          note: `last ${numbers.windowDays} days`,
        },
        { label: "Arrived", value: formatPercent(numbers.deliveredRate) },
        {
          label: "Median time to arrive",
          value: formatDuration(numbers.deliverP50),
        },
        {
          label: "Median refund",
          value: formatDuration(numbers.refundP50),
          note: numbers.refundP90 !== null ? `9 in 10 within ${formatDuration(numbers.refundP90)}` : undefined,
        },
        {
          label: "Matches the escrow’s events",
          value: numbers.matches ? "Yes" : "Checking",
        },
      ]
    : [];
  return (
    <Section id="record" phoneScreens={2}>
      <Head title="Every bill, counted in public.">
        <p>
          Delivered or refunded, read from the escrow’s own events on QIE every
          minute.{" "}
          <Link
            href="/scorecard"
            className="lp-link font-semibold text-foreground"
          >
            Open the scorecard
          </Link>
        </p>
      </Head>
      <div className="mt-10 grid flex-1 gap-6 lg:mt-12 lg:grid-cols-12">
        <div data-ui className={cn(MOCK, "lg:col-span-6")}>
          <h3 className="lp-label">The scorecard</h3>
          {rows.length ? (
            <dl className="mt-2 divide-y divide-border">
              {rows.map((row) => (
                <div
                  key={row.label}
                  className="flex items-baseline justify-between gap-4 py-3.5 sm:max-lg:py-2.5"
                >
                  <dt className="text-base">
                    {row.label}
                    {row.note ? (
                      <span className="block text-[13px] text-muted-foreground">
                        {row.note}
                      </span>
                    ) : null}
                  </dt>
                  <dd className="amount font-display text-2xl font-semibold tracking-[-0.03em]">
                    {row.value}
                  </dd>
                </div>
              ))}
            </dl>
          ) : (
            <p className="mt-3 text-base text-body">
              The numbers are taking a moment.{" "}
              <Link
                href="/scorecard"
                className="lp-link font-semibold text-foreground"
              >
                See them on the scorecard
              </Link>
            </p>
          )}
        </div>

        <div data-ui className={cn(MOCK, "flex flex-col lg:col-span-6")}>
          <h3 className="lp-label">Just finished on QIE</h3>
          {outcomes && outcomes.length ? (
            <ul className="mt-2 divide-y divide-border sm:max-lg:[&>li:nth-child(n+4)]:hidden">
              {outcomes.slice(0, 5).map((item, i) => {
                const delivered = item.outcome === "delivered";
                return (
                  <li
                    key={`${item.finishedAt}-${i}`}
                    className="flex items-center gap-3 py-3"
                  >
                    <OperatorLogo
                      name={item.service.name}
                      logo={item.service.logo}
                      className="size-9"
                    />
                    <div className="flex min-w-0 flex-1 flex-col gap-1 sm:flex-row sm:items-center sm:gap-3">
                      <div className="min-w-0 sm:flex-1">
                        <p className="truncate text-base font-semibold">
                          <span translate="no">{item.service.name}</span>{" "}
                          {KIND_WORD[item.service.kind] ?? ""}{" "}
                          <span className="amount font-normal text-body">
                            {formatNaira(item.amountLocal)}
                          </span>
                        </p>
                        <p className="text-[13px] text-muted-foreground">
                          {ago(item.finishedAt, now)}
                        </p>
                      </div>
                      <span
                        className={cn(
                          "inline-flex w-fit shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-[13px] font-semibold",
                          delivered
                            ? "bg-success text-success-ink"
                            : "bg-refund-surface text-refund",
                        )}
                      >
                        {delivered ? (
                          <Check className="size-3.5" />
                        ) : (
                          <RotateCcw className="size-3.5" />
                        )}
                        {delivered ? "Delivered" : "Refunded"}
                        {item.seconds !== null
                          ? ` in ${formatDuration(item.seconds)}`
                          : ""}
                      </span>
                    </div>
                    {item.txUrl ? (
                      <a
                        href={item.txUrl}
                        target="_blank"
                        rel="noreferrer"
                        aria-label="See the release on the QIE explorer"
                        className="-m-2 grid size-11 shrink-0 place-items-center rounded-full text-muted-foreground transition-colors hover:text-foreground"
                      >
                        <ArrowUpRight className="size-4" />
                      </a>
                    ) : (
                      <span aria-hidden className="size-7 shrink-0" />
                    )}
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="mt-3 text-base text-body">
              {outcomes
                ? "No bill has finished here yet this week."
                : "The list is taking a moment."}
            </p>
          )}
          <Link
            href="/app/try"
            className="mt-auto flex items-center gap-2 pt-5 font-semibold"
          >
            <span className="lp-link">{`Watch one land: gift ${formatNaira(DEMO_LINE.amountLocal)} of airtime`}</span>
            <ArrowRight className="size-4" />
          </Link>
        </div>
      </div>
    </Section>
  );
}

// ── QIE back and invites ─────────────────────────────────────────────────────────────────────────

export function Rewards({ bare = false }: { bare?: boolean } = {}) {
  const tiers = [
    { icon: Plus, label: "Every wallet", mult: REWARDS.tierMultiplier.default },
    { icon: Gem, label: "Paid .qie name", mult: REWARDS.tierMultiplier.paidId },
    {
      icon: BadgeCheck,
      label: "Verified QIE ID",
      mult: REWARDS.tierMultiplier.verified,
    },
  ];
  const back = (mult: number) =>
    kobo(Math.round(earnedOn1000 * REWARDS.cashbackShare * mult * 100) / 100);
  return (
    <Section id="rewards" phoneScreens={2} bare={bare}>
      <Head title="QIE back on every bill that arrives.">
        <p>{`Cashback is ${pct(REWARDS.cashbackShare)} of what Todoku earns on your bill, times your QIE ID tier.`}</p>
      </Head>
      <div className="mt-10 grid flex-1 gap-6 lg:mt-12 lg:grid-cols-12">
        <div
          data-ui
          className={cn(MOCK, "flex min-w-0 flex-col lg:col-span-6")}
        >
          <h3 className="lp-label">
            Back on ₦1,000 of <span translate="no">MTN</span> airtime
          </h3>
          <ol className="mt-2 divide-y divide-border">
            {tiers.map((tier) => (
              <li
                key={tier.label}
                className="flex items-center gap-3 py-5 sm:gap-4 sm:py-4 lg:py-6"
              >
                <span className="grid size-10 shrink-0 place-items-center rounded-full bg-muted sm:size-11">
                  <tier.icon className="size-5" />
                </span>
                <p className="min-w-0 flex-1 text-base font-semibold sm:text-[17px]">
                  {tier.label}
                </p>
                <p className="amount hidden w-12 text-right text-base text-body sm:block">
                  {tier.mult}×
                </p>
                <p className="amount text-right font-display text-2xl font-semibold tracking-[-0.04em] sm:w-28 sm:text-4xl">
                  {back(tier.mult)}
                </p>
              </li>
            ))}
          </ol>
          <p className="mt-auto border-t border-border pt-4 text-[13px] text-muted-foreground">
            {`Paid in QIE once the bill arrives. Up to ${formatNaira(REWARDS.perOrderMaxLocal)} an order and ${formatNaira(REWARDS.perWalletDailyLocal)} a day.`}
          </p>
        </div>
        <div
          data-ui
          className={cn(MOCK, "flex min-w-0 flex-col lg:col-span-6")}
        >
          <h3 className="text-xl font-semibold tracking-[-0.02em]">
            Invite a friend
          </h3>
          <p className="mt-1 text-base leading-relaxed text-body">
            {`You earn ${pct(REWARDS.referralShare)} of what Todoku makes on their bills for ${REWARDS.referralWindowDays} days, paid in QIE.`}
          </p>
          <ol className="mt-5 grid gap-3 sm:max-lg:hidden">
            {[
              "They open your link and pay a bill",
              "The bill arrives",
              `${pct(REWARDS.referralShare)} of Todoku’s share comes to you in QIE`,
            ].map((line, i) => (
              <li key={line} className="flex items-center gap-3 text-base">
                <span className="amount grid size-8 shrink-0 place-items-center rounded-full bg-muted text-sm font-semibold">
                  {i + 1}
                </span>
                {line}
              </li>
            ))}
          </ol>
          <div className="mt-auto pt-6">
            <p className="lp-label">Your invite link</p>
            <p
              translate="no"
              className="mt-1.5 flex h-12 items-center truncate rounded-full border border-border px-4 font-mono text-[13px]"
            >
              todoku · ?ref=…
            </p>
            <Link
              href="/app/rewards"
              className="mt-4 flex items-center gap-2 font-semibold"
            >
              <span className="lp-link">Get your invite link</span>
              <ArrowRight className="size-4" />
            </Link>
          </div>
        </div>
      </div>
    </Section>
  );
}

// ── Built on QIE ─────────────────────────────────────────────────────────────────────────────────

export function BuiltOnQie() {
  return (
    <Section id="qie" phoneScreens={2}>
      <Head title="Every part that moves money runs on QIE.">
        <p>
          The chain, the wallet, the swap, the stable coin and the names: each
          one does a real job in Todoku.{" "}
          <a
            href={QIE_NETWORKS.mainnet.explorerUrl}
            target="_blank"
            rel="noreferrer"
            className="lp-link font-semibold text-foreground"
          >
            Open the QIE explorer
          </a>{" "}
          or{" "}
          <Link href="/docs/qie" className="lp-link font-semibold text-foreground">
            read how each piece is used
          </Link>
        </p>
      </Head>
      <QieHub />
    </Section>
  );
}

// ── Questions ────────────────────────────────────────────────────────────────────────────────────

export function Faq() {
  const items = [
    {
      q: "Do I need naira, a bank account or a sign-up?",
      a: "No. You pay with the QIE or QUSDC in your wallet. A passkey or a guest account makes one for you in a tap, and your first ₦100 bill is on us.",
    },
    {
      q: "What does it cost?",
      a: "The bill’s face value plus about 1%: Todoku prices QUSDC 1% under the market rate. That and the provider’s commission are how Todoku is paid. Paying in QIE adds the swap’s cost, shown before you pay.",
    },
    {
      q: "Is it on QIE mainnet?",
      a: "Yes. The escrow and the naira rate feed run on QIE mainnet with verified source, and every receipt links its payment and its release or refund on the explorer.",
    },
    {
      q: "How do I get QIE?",
      a: "Bring USDC, USDT, ETH, BNB or SOL from another chain with Todoku Bridge; it lands in your wallet as QIE. Or buy it on an exchange that lists QIE and withdraw on the QIE network. The Wallet in the app shows every way, with your address.",
    },
    {
      q: "Can I pay from WhatsApp or Telegram?",
      a: "Telegram, yes: link your wallet and get delivery notices and one-tap renewals. Or make a pay link and send it anywhere; whoever opens it pays with QIE.",
    },
  ];
  return (
    <Section id="faq" phoneScreens={2}>
      <div className="grid flex-1 grid-rows-[auto_1fr] items-start gap-8 lg:grid-cols-12 lg:grid-rows-1 lg:gap-6">
        <div className="space-y-8 lg:col-[1/7]">
          <div className="space-y-3">
            <h2 className="lp-h2">Questions about paying with QIE</h2>
            <p className="text-base text-body">
              More answers, with every screen, in{" "}
              <Link href="/docs" className="lp-link font-semibold text-foreground">
                the docs
              </Link>
              .
            </p>
          </div>
          {/* Help lives on every order: the same card the order page shows */}
          <div data-ui className={cn(MOCK, "max-w-md")}>
            <div className="flex items-center gap-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-full bg-muted">
                <LifeBuoy className="size-[18px]" />
              </span>
              <h3 className="font-semibold">Something wrong with an order?</h3>
            </div>
            <p className="mt-4 rounded-xl border border-border px-3 py-3 text-[15px] text-muted-foreground">
              Tell us what happened…
            </p>
            <div className="mt-3 flex items-center justify-between gap-3">
              <p className="text-[13px] text-muted-foreground">
                Replies show on the order page
              </p>
              <span className="flex h-12 items-center rounded-full bg-primary px-5 text-[15px] font-semibold text-primary-foreground">
                Send
              </span>
            </div>
          </div>
        </div>
        {/* One answer open at a time (the native exclusive accordion: details sharing a name). */}
        <div className="divide-y divide-border self-start lg:col-[7/13]">
          {items.map((item, i) => (
            <details key={item.q} name="faq" open={i === 0} className="group py-5">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-lg font-semibold tracking-[-0.02em] [&::-webkit-details-marker]:hidden">
                {item.q}
                <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-full bg-muted text-lg transition-transform group-open:rotate-45">
                  +
                </span>
              </summary>
              <p className="mt-2 pr-12 text-base leading-relaxed text-body">{item.a}</p>
            </details>
          ))}
        </div>
      </div>
    </Section>
  );
}
