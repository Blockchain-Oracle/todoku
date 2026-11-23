/* eslint-disable @next/next/no-img-element -- local logos */
import { ArrowRight, BadgeCheck, Gem, Layers, PenLine, Plus, Printer, QrCode, RotateCcw, Store, Users } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { AGENT, REWARDS } from "@/config/constants";
import { serviceById } from "@/config/services";
import { formatNaira } from "@/lib/format";
import { cn } from "@/lib/utils";

/**
 * The landing page's server-rendered sections. Every example figure is computed from the same constants the app
 * charges with (MTN's 3% commission, the 50% agent share, the 25% cashback and invite shares), so the page can never
 * promise something the product doesn't do.
 */

const mtn = serviceById("ng-airtime-mtn");
const commissionOn1000 = 1000 * (mtn?.commission ?? 0);
const agentKeeps = Math.floor(commissionOn1000 * AGENT.discountShare * 100) / 100;
const pctOfMargin = (share: number) => `${Math.round(share * 100)}%`;

export function SectionHead({ n, eyebrow, title, second, children }: { n?: string; eyebrow: string; title: string; second?: string; children?: ReactNode }) {
  return (
    <div className="max-w-3xl space-y-4">
      <p className="font-mono text-[11px] uppercase tracking-[0.1em] text-muted-foreground">
        {n ? <span className="text-foreground">[{n}] </span> : null}
        {eyebrow}
      </p>
      <h2 className="text-balance font-display text-[2.3rem] font-semibold leading-[1.02] tracking-[-0.045em] sm:text-5xl">
        {title}
        {second ? <span className="block text-second">{second}</span> : null}
      </h2>
      {children ? <div className="max-w-2xl text-[17px] leading-relaxed text-muted-foreground">{children}</div> : null}
    </div>
  );
}

// ── [01] How it works: captions under the escrow beam ──────────────────────────────────────────

export function HowSteps() {
  const steps = [
    {
      title: "You pay in QIE",
      body: "One signature from your own wallet. Inside the same transaction, QIEDEX swaps it into the exact QUSDC the bill costs; the change comes straight back.",
    },
    {
      title: "The escrow holds it",
      body: "The money waits in a contract on QIE that only knows three ways out: to Todoku once the bill arrives, back to you if it fails, or back to you when you ask after 24 hours.",
    },
    {
      title: "It arrives, or comes back",
      body: "Airtime and data land in seconds, tokens and PINs come to you privately. If the provider fails, the refund is automatic, usually within a minute.",
    },
  ];
  return (
    <ol className="grid gap-4 md:grid-cols-3">
      {steps.map((step, i) => (
        <li key={step.title} className="space-y-2 border-t border-foreground/15 pt-4">
          <p className="font-mono text-xs text-muted-foreground">0{i + 1}</p>
          <p className="text-lg font-semibold tracking-[-0.02em]">{step.title}</p>
          <p className="text-[15px] leading-relaxed text-muted-foreground">{step.body}</p>
        </li>
      ))}
    </ol>
  );
}

// ── [03] For shops ─────────────────────────────────────────────────────────────────────────────

function ShopPoint({ icon: Icon, title, children }: { icon: typeof Store; title: string; children: ReactNode }) {
  return (
    <li className="flex gap-3">
      <span className="grid size-9 shrink-0 place-items-center rounded-full bg-card">
        <Icon className="size-4" />
      </span>
      <div>
        <p className="font-semibold tracking-[-0.01em]">{title}</p>
        <p className="text-[15px] text-muted-foreground">{children}</p>
      </div>
    </li>
  );
}

/** A shop receipt as it prints on 58 mm paper (the real print layout's content, with an example sale). */
function SampleReceipt() {
  return (
    <div className="relative mx-auto w-fit">
    <figure className="relative mx-auto w-[15.5rem] rotate-[-1deg] bg-[#fffdf8] px-4 pb-6 pt-5 font-mono text-[11px] leading-snug text-[#161617] shadow-[0_30px_50px_-28px_rgb(22_22_23/0.6)] [clip-path:polygon(0_0,100%_0,100%_calc(100%-8px),95%_100%,90%_calc(100%-8px),85%_100%,80%_calc(100%-8px),75%_100%,70%_calc(100%-8px),65%_100%,60%_calc(100%-8px),55%_100%,50%_calc(100%-8px),45%_100%,40%_calc(100%-8px),35%_100%,30%_calc(100%-8px),25%_100%,20%_calc(100%-8px),15%_100%,10%_calc(100%-8px),5%_100%,0_calc(100%-8px))]">
      <p className="text-center text-[13px] font-bold uppercase">Your shop name</p>
      <p className="text-center">Your area · your number</p>
      <div className="my-2 border-t border-dashed border-[#161617]" />
      <p className="flex justify-between"><span>Customer</span><span>Walk-in</span></p>
      <p className="flex justify-between"><span>Meter</span><span>4512 0098 7731</span></p>
      <p className="font-bold">Ikeja Electric · Prepaid</p>
      <p className="flex justify-between"><span>Amount</span><span className="font-bold">₦5,000</span></p>
      <p className="flex justify-between"><span>Status</span><span className="font-bold">DELIVERED</span></p>
      <div className="my-2 border-t border-dashed border-[#161617]" />
      <p className="text-center">TOKEN</p>
      <p className="text-center text-[14px] font-bold tracking-wide">1234 5678 9012 3456 7890</p>
      <div className="my-2 border-t border-dashed border-[#161617]" />
      <p className="text-center text-[10px]">If it doesn&apos;t arrive, the shop gets the money back and refunds you.</p>
      <figcaption className="sr-only">A sample shop receipt</figcaption>
    </figure>
    <span aria-hidden className="absolute -right-4 -top-3 rotate-[6deg] rounded-full bg-live px-2.5 py-1 text-[11px] font-semibold text-white">
      Sample receipt
    </span>
    </div>
  );
}

export function Shops() {
  return (
    <div className="grid items-center gap-10 rounded-[36px] bg-butter p-6 sm:p-10 lg:grid-cols-[1.2fr_1fr]">
      <div className="space-y-8">
        <SectionHead n="03" eyebrow="For shops and agents" title="Sell bills to people who pay cash." second="Keep part of every sale.">
          <p>
            Your customer hands you cash; you pay in QIE at the agent price and print their receipt. On ₦1,000 of MTN airtime
            you pay {formatNaira(1000 - agentKeeps, { kobo: !Number.isInteger(agentKeeps) })} and keep{" "}
            {formatNaira(agentKeeps, { kobo: !Number.isInteger(agentKeeps) })}.
          </p>
        </SectionHead>
        <ul className="grid gap-4 sm:grid-cols-2">
          <ShopPoint icon={BadgeCheck} title="Qualify with QIE ID">A verified QIE ID or a paid .qie name opens your shop in a minute.</ShopPoint>
          <ShopPoint icon={Printer} title="Receipts with your name">Printed on 58 or 80 mm, token included, with a QR to check it arrived.</ShopPoint>
          <ShopPoint icon={Layers} title="Twenty numbers, one payment">Bulk sales for offices and families, each number with its own status.</ShopPoint>
          <ShopPoint icon={Store} title="Your own page">todoku/a/your-name. Earn {pctOfMargin(AGENT.shopShare)} of the margin on every bill paid through it.</ShopPoint>
        </ul>
        <Link
          href="/app/agent"
          className="inline-flex h-12 items-center gap-2 rounded-full bg-primary px-6 font-semibold text-primary-foreground transition-transform hover:scale-[1.02]"
        >
          Open your shop <ArrowRight className="size-4" />
        </Link>
      </div>
      <SampleReceipt />
    </div>
  );
}

// ── Drops ──────────────────────────────────────────────────────────────────────────────────────

/** [04] Drops (C13): airtime for a whole group, funded once, claimed with a signature, the rest comes back. */
export function Drops() {
  return (
    <div className="grid items-center gap-10 rounded-[36px] bg-blush p-6 sm:p-10 lg:grid-cols-[1fr_1.1fr]">
      <SampleDrop />
      <div className="space-y-8">
        <SectionHead n="04" eyebrow="Drops" title="Gift airtime to a whole group." second="Each person claims their own.">
          <p>
            Fund it once in QIE and share one link. Everyone claims with their own number and one signature, with no gas
            and no app to install. Whatever nobody claims comes back to you when it ends.
          </p>
        </SectionHead>
        <ul className="grid gap-4 sm:grid-cols-2">
          <ShopPoint icon={Users} title="One per person">One claim per number and per wallet, or verified QIE IDs only.</ShopPoint>
          <ShopPoint icon={QrCode} title="A link or a QR">Share it in a group chat, or show the code in a room.</ShopPoint>
          <ShopPoint icon={PenLine} title="A signature, no gas">Claiming costs nothing. New wallets get a little QIE to start.</ShopPoint>
          <ShopPoint icon={RotateCcw} title="The rest comes back">Unclaimed money returns to your wallet on its own at the end.</ShopPoint>
        </ul>
        <Link
          href="/app/drops/new"
          className="inline-flex h-12 items-center gap-2 rounded-full bg-primary px-6 font-semibold text-primary-foreground transition-transform hover:scale-[1.02]"
        >
          Start a drop <ArrowRight className="size-4" />
        </Link>
      </div>
    </div>
  );
}

/** What a drop looks like to the people it's for (the real gift card's layout, with an example drop). */
function SampleDrop() {
  return (
    <div className="relative mx-auto w-full max-w-sm">
      <span aria-hidden className="absolute -right-3 -top-3 z-10 rotate-[6deg] rounded-full bg-live px-2.5 py-1 text-[11px] font-semibold text-white">
        Example drop
      </span>
      <figure className="relative overflow-hidden rounded-[30px] bg-ink p-6 text-ink-foreground shadow-[0_30px_60px_-30px_rgb(22_22_23/0.7)]">
        <div aria-hidden className="pointer-events-none absolute -right-16 -top-16 size-56 rounded-full bg-[radial-gradient(closest-side,rgb(255_90_31/0.35),transparent)]" />
        <div className="relative flex items-center justify-between">
          <p className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.08em] text-ink-foreground/65">
            <span className="size-2 rounded-full bg-live" /> Airtime drop
          </p>
          <span className="flex -space-x-1.5">
            {["mtn", "airtel", "glo", "9mobile"].map((n) => (
              <img key={n} src={`/logos/${n}.png`} alt="" className="size-7 rounded-full bg-white ring-2 ring-ink" />
            ))}
          </span>
        </div>
        <p className="relative mt-5 font-display text-[1.45rem] font-semibold tracking-[-0.03em]">Your group&apos;s name here</p>
        <p className="relative mt-1 text-sm text-ink-foreground/65">from your.qie</p>
        <p className="relative mt-6 font-mono text-[10.5px] uppercase tracking-[0.08em] text-ink-foreground/55">Each person gets</p>
        <p className="amount relative font-display text-[2.6rem] font-semibold leading-none tracking-[-0.05em]">₦500</p>
        <p className="relative mt-1 text-sm text-ink-foreground/70">Any network airtime</p>
        <div className="relative mt-5 h-2 overflow-hidden rounded-full bg-ink-foreground/10">
          <div className="h-full w-[40%] rounded-full bg-live" />
        </div>
        <p className="relative mt-2 text-xs text-ink-foreground/65">Claimed with one signature · no gas</p>
        <figcaption className="sr-only">An example drop</figcaption>
      </figure>
    </div>
  );
}

// ── QIE back ───────────────────────────────────────────────────────────────────────────────────

export function QieBack() {
  const tiers = [
    { icon: Plus, label: "Every wallet", mult: REWARDS.tierMultiplier.default, note: "Pay any bill" },
    { icon: Gem, label: "Paid .qie name", mult: REWARDS.tierMultiplier.paidId, note: "Own a paid name on QIE ID" },
    { icon: BadgeCheck, label: "Verified QIE ID", mult: REWARDS.tierMultiplier.verified, note: "Verify once on QIE ID" },
  ];
  return (
    <div className="grid gap-10 lg:grid-cols-[1fr_1.15fr] lg:items-end">
      <SectionHead eyebrow="QIE back" title="Every bill that arrives pays you back." second="In QIE, minutes later.">
        <p>
          Cashback is a share of what Todoku earns on your bill, so it never costs more than the bill makes. Invite a friend
          and you earn {pctOfMargin(REWARDS.referralShare)} of it on their bills for {REWARDS.referralWindowDays} days.
        </p>
      </SectionHead>
      <ol className="grid grid-cols-3 gap-2 sm:gap-3">
        {tiers.map((tier, i) => (
          <li
            key={tier.label}
            className={cn(
              "flex flex-col justify-between gap-6 rounded-3xl border border-border bg-card p-4 sm:gap-10 sm:p-5",
              ["sm:min-h-44", "sm:min-h-52", "sm:min-h-60"][i],
            )}
          >
            <tier.icon className="size-5" />
            <div>
              <p className="amount font-display text-[2rem] font-semibold leading-none tracking-[-0.05em] sm:text-5xl">{tier.mult}×</p>
              <p className="mt-2 text-sm font-semibold leading-tight sm:text-base">{tier.label}</p>
              <p className="hidden text-sm text-muted-foreground sm:block">{tier.note}</p>
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}

// ── Built on QIE ───────────────────────────────────────────────────────────────────────────────

export function BuiltOnQie() {
  const parts = [
    { logo: "/logos/qie-mark.png", name: "QIE mainnet", role: "The escrow contract holds every payment and settles it in the open." },
    { logo: "/logos/qie-wallet.png", name: "QIE Wallet", role: "Todoku opens inside it; paying is one signature." },
    { logo: "/logos/qiedex.png", name: "QIEDEX", role: "Swaps QIE into the exact QUSDC a bill costs, inside the payment." },
    { logo: "/logos/qusdc.png", name: "QUSDC", role: "Every order is held and refunded in a stable amount." },
    { logo: "/logos/qie-id.png", name: "QIE ID", role: "Names on receipts, the cashback tier, and who may run a shop." },
    { logo: "/logos/qie-mark.png", name: "Naira feed", role: "The naira rate Todoku prices with, published on QIE for any app to read." },
  ];
  return (
    <div className="space-y-10">
      <SectionHead eyebrow="Built on QIE" title="Every part that moves money" second="runs on QIE." />
      <ul className="grid gap-px overflow-hidden rounded-[28px] border border-border bg-border sm:grid-cols-2 lg:grid-cols-3">
        {parts.map((part) => (
          <li key={part.name} className="flex gap-4 bg-background p-6">
            <img src={part.logo} alt="" className="size-10 shrink-0 rounded-full bg-card object-contain p-0.5" />
            <div>
              <p className="font-semibold tracking-[-0.01em]">{part.name}</p>
              <p className="text-[15px] text-muted-foreground">{part.role}</p>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

// ── FAQ ────────────────────────────────────────────────────────────────────────────────────────

export function Faq() {
  const items = [
    {
      q: "What happens if my airtime or token never arrives?",
      a: "The escrow sends your money back on its own as soon as the provider reports a failure, usually within a minute. If nothing is heard for 24 hours, a Take it back button lets you reclaim it yourself, with no one's permission.",
    },
    {
      q: "Do I need naira, a bank account or to sign up?",
      a: "No. You pay with the QIE or QUSDC already in your wallet. There's no account to make; signing in with your wallet is only for seeing your history and tokens.",
    },
    {
      q: "What does it cost?",
      a: "The bill's face value and nothing more: Todoku is paid from the provider's commission, not from you. Paying in QIE includes the QIEDEX swap, shown before you pay.",
    },
    {
      q: "Who holds my money while it's on its way?",
      a: "A contract on QIE, not a company account. It can only pay the bill, refund you, or let you take it back. Anyone can read its events on the explorer.",
    },
    {
      q: "Where does it work?",
      a: "Nigeria: airtime and data on MTN, Airtel, Glo and T2, electricity on 12 DisCos, DStv, GOtv, StarTimes and Showmax, WAEC and JAMB PINs.",
    },
  ];
  return (
    <div className="grid gap-10 lg:grid-cols-[1fr_1.4fr]">
      <SectionHead eyebrow="Questions" title="Plain answers." />
      <div className="divide-y divide-border border-y border-border">
        {items.map((item) => (
          <details key={item.q} className="group py-5 [&_summary::-webkit-details-marker]:hidden">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-lg font-semibold tracking-[-0.02em]">
              {item.q}
              <Plus className="size-5 shrink-0 transition-transform group-open:rotate-45" />
            </summary>
            <p className="mt-3 max-w-2xl text-[15px] leading-relaxed text-muted-foreground">{item.a}</p>
          </details>
        ))}
      </div>
    </div>
  );
}

// ── Closing band ───────────────────────────────────────────────────────────────────────────────

export function Closing() {
  return (
    <div className="relative overflow-hidden rounded-[36px] bg-primary px-6 py-14 text-primary-foreground sm:px-12 sm:py-20">
      <p className="font-mono text-[11px] uppercase tracking-[0.1em] opacity-60">届く · to arrive</p>
      <h2 className="mt-4 max-w-3xl text-balance font-display text-[2.6rem] font-semibold leading-[1] tracking-[-0.05em] sm:text-6xl">
        Arrives, or comes back.
      </h2>
      <div className="mt-8 flex flex-wrap gap-3">
        <Link href="/app" className="inline-flex h-12 items-center gap-2 rounded-full bg-primary-foreground px-6 font-semibold text-primary">
          Pay a bill <ArrowRight className="size-4" />
        </Link>
        <Link href="/app/try" className="inline-flex h-12 items-center gap-2 rounded-full border border-primary-foreground/30 px-6 font-semibold">
          Gift ₦100 and watch it land
        </Link>
      </div>
      <span aria-hidden className="absolute right-8 top-8 size-4 rounded-full bg-live sm:right-12 sm:top-12 sm:size-5" />
    </div>
  );
}
