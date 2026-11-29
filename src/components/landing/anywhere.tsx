/* eslint-disable @next/next/no-img-element -- local logos */
import { ArrowRight, BellRing, Check, Landmark, Link2, QrCode, RotateCcw } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { OperatorLogo } from "@/components/app/pay/operator-logo";
import { LOAN } from "@/config/constants";
import { clientEnv } from "@/config/env";
import { formatNaira } from "@/lib/format";

import { Head, Section } from "./frame";

/**
 * Pay it from wherever you are: the other ways in, each with a drawn picture of the real screen it opens (data-ui).
 * A pay link for someone else to pay, Telegram notices, and a loan on QIELend instead of selling QIE (AI apps have their
 * own section). Every one still ends in the payer's own wallet signature.
 */

function WayCard({
  kicker,
  title,
  body,
  cta,
  children,
}: {
  kicker: string;
  title: string;
  body: string;
  cta: ReactNode;
  children: ReactNode;
}) {
  return (
    <li className="flex flex-col gap-3 rounded-[28px] bg-card p-5 transition-transform duration-200 hover:-translate-y-0.5 motion-reduce:transition-none motion-reduce:hover:translate-y-0 sm:gap-4 sm:p-6">
      <div>
        <p className="lp-label">{kicker}</p>
        <h3 className="mt-1 text-xl font-semibold tracking-[-0.02em]">{title}</h3>
        {/* On a phone the picture says it; the section stays two screens tall. */}
        <p className="mt-1 hidden text-base leading-relaxed text-body sm:block">{body}</p>
      </div>
      <div data-ui className="flex flex-1 flex-col justify-center rounded-2xl border border-border p-4">
        {children}
      </div>
      <div className="text-[15px] font-semibold">{cta}</div>
    </li>
  );
}

function CtaLink({ href, children, external = false }: { href: string; children: ReactNode; external?: boolean }) {
  const className = "inline-flex items-center gap-1.5 underline-offset-4 hover:underline";
  return external ? (
    <a href={href} target="_blank" rel="noreferrer" className={className}>
      {children} <ArrowRight className="size-4" />
    </a>
  ) : (
    <Link href={href} className={className}>
      {children} <ArrowRight className="size-4" />
    </Link>
  );
}

export function Anywhere({ bare = false }: { bare?: boolean } = {}) {
  const bot = clientEnv.NEXT_PUBLIC_TELEGRAM_BOT;
  const healthTarget = LOAN.targetHealth;
  return (
    <Section id="anywhere" phoneScreens={2} bare={bare}>
      <Head title="Pay it from wherever you are.">
        <p>
          Send a link, get notices on Telegram, or borrow instead of selling. You
          still approve every payment in your own wallet.
        </p>
      </Head>
      <ul className="mt-8 grid flex-1 gap-3 sm:gap-4 md:grid-cols-3 lg:mt-12 lg:gap-5">
        <WayCard
          kicker="Pay links"
          title="Ask someone to pay"
          body="Make the bill, share one link. Anyone opens it and pays with QIE."
          cta={<CtaLink href="/app/ask">Make a pay link</CtaLink>}
        >
          <div className="flex items-center gap-2.5">
            <OperatorLogo name="MTN" logo="mtn.png" className="size-9" />
            <div className="min-w-0">
              <p className="text-[15px] font-semibold">MTN airtime</p>
              <p className="text-[13px] text-muted-foreground">•••• 4567 · “Airtime for mum”</p>
            </div>
          </div>
          <div className="mt-4 flex items-end justify-between">
            <p className="amount font-display text-3xl font-semibold tracking-[-0.04em]">{formatNaira(2000)}</p>
            <QrCode aria-hidden className="size-12" strokeWidth={1.2} />
          </div>
          <p className="mt-4 flex h-11 items-center justify-center rounded-full bg-primary text-[15px] font-semibold text-primary-foreground">
            Pay {formatNaira(2000)} with QIE
          </p>
        </WayCard>

        <WayCard
          kicker="Telegram"
          title="Know when it lands"
          body="Delivery and refund notices, reminders before TV or data runs out."
          cta={bot ? <CtaLink href={`https://t.me/${bot}`} external>Open the bot</CtaLink> : <CtaLink href="/app/account">Connect in Account</CtaLink>}
        >
          <div className="flex items-start gap-2.5">
            <img src="/brand/telegram-avatar.png" alt="" width={32} height={32} className="size-8 shrink-0 rounded-full" />
            <div className="min-w-0 rounded-2xl rounded-tl-md bg-muted px-3.5 py-2.5 text-[14px] leading-snug">
              <p className="font-semibold">Todoku</p>
              <p className="mt-1 flex items-start gap-1.5">
                <Check className="mt-0.5 size-4 shrink-0 text-success-ink" />
                <span>Delivered: MTN airtime {formatNaira(2000)} to •••• 4567</span>
              </p>
            </div>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2 text-[13px] font-semibold">
            <span className="flex h-9 items-center justify-center gap-1.5 rounded-full bg-mint text-success-foreground">
              <RotateCcw className="size-3.5" /> Buy again
            </span>
            <span className="flex h-9 items-center justify-center gap-1.5 rounded-full border border-border">
              <BellRing className="size-3.5" /> Remind me
            </span>
          </div>
        </WayCard>

        <WayCard
          kicker="QIELend"
          title="Borrow, don’t sell"
          body="Keep your QIE. Borrow the bill in QUSDC against it on QIELend, in a few guided steps."
          cta={<CtaLink href="/app">Pay a bill</CtaLink>}
        >
          <div className="flex items-center gap-2.5">
            <img src="/logos/qielend.png" alt="" width={32} height={32} className="size-8 rounded-full" />
            <div>
              <p className="text-[15px] font-semibold">Loan for this bill</p>
              <p className="text-[13px] text-muted-foreground">QIE stays yours, as collateral</p>
            </div>
          </div>
          <div className="mt-4">
            <div className="flex items-baseline justify-between text-[13px]">
              <span className="text-muted-foreground">Health after</span>
              <span className="amount font-semibold text-success-ink">{healthTarget.toFixed(1)}</span>
            </div>
            <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-muted">
              <div className="h-full w-2/3 rounded-full bg-success-ink" />
            </div>
          </div>
          <div className="mt-4 flex items-center gap-2 text-[13px] text-muted-foreground">
            <Landmark className="size-4" /> Repay on QIELend any time
            <Link2 className="ml-auto size-4" aria-hidden />
          </div>
        </WayCard>
      </ul>
    </Section>
  );
}
