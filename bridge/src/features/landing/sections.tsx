import { ArrowRight, BadgeCheck, Check, Clock, Fuel, PenLine, X } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { LogoImage, TokenLogo } from "@/components/ui/token-logo";
import { clientEnv } from "@/config/env";
import { EVM_SOURCE_CHAINS, findChain } from "@/engine/chains";
import { QIE_SIDE } from "@/engine/pairs";
import type { SampleQuote } from "@/server/landing";

/** An eyebrow and a two-tone heading, the same on every section (Todoku's landing rhythm). */
function Heading({ eyebrow, first, second, center }: { eyebrow: string; first: string; second: string; center?: boolean }) {
  return (
    <div className={center ? "flex flex-col items-center text-center" : ""}>
      <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-muted-foreground">/ {eyebrow}</p>
      <h2 className="mt-3 font-display text-[2.4rem] font-bold leading-[0.95] tracking-[-0.045em] sm:text-[3.4rem]">
        {first}
        <span className="block text-second">{second}</span>
      </h2>
    </div>
  );
}

const BNB = { logo: findChain(56)?.logo, symbol: "BNB" };
const ETH = { logo: findChain(1)?.logo, symbol: "ETH" };

function Arrival({ from, to, good, note }: { from: ReactNode; to: ReactNode; good?: boolean; note: string }) {
  return (
    <div className={good ? "flex flex-col gap-5 rounded-[1.75rem] bg-[#161617] p-6 text-white" : "flex flex-col gap-5 rounded-[1.75rem] bg-card p-6 ring-1 ring-border"}>
      <div className="flex items-center gap-3">
        {from}
        <ArrowRight aria-hidden className={good ? "size-5 text-[var(--live)]" : "size-5 text-muted-foreground"} />
        {to}
      </div>
      <p className={good ? "flex items-center gap-2 text-sm font-semibold text-[#5bc18a]" : "flex items-center gap-2 text-sm font-medium text-muted-foreground"}>
        {good ? <Check aria-hidden className="size-4" /> : <X aria-hidden className="size-4 text-destructive" />}
        {note}
      </p>
    </div>
  );
}

function Coin({ logo, symbol, label, wrapped }: { logo?: string; symbol: string; label: string; wrapped?: boolean }) {
  return (
    <span className="flex items-center gap-2.5">
      <TokenLogo logo={logo} symbol={symbol} size={40} wrapped={wrapped} />
      <span className="flex flex-col">
        <span className="font-display text-xl font-bold leading-none tracking-[-0.03em]">{symbol}</span>
        <span className="mt-1 text-xs opacity-60">{label}</span>
      </span>
    </span>
  );
}

/** Why it exists: what QIE's own bridge hands you for BNB and ETH, next to what this one hands you. */
export function Why() {
  return (
    <section className="wrap py-20 sm:py-28">
      <Heading eyebrow="Why" first="Send BNB to QIE, get WBNB." second="Send anything here, get QIE." />
      <div className="mt-10 grid gap-3 md:grid-cols-3">
        <Arrival from={<Coin {...BNB} label="on BNB Chain" />} to={<Coin logo={BNB.logo} symbol="WBNB" label="on QIE" />} note="Can't pay a fee on QIE" />
        <Arrival from={<Coin {...ETH} label="on Ethereum" />} to={<Coin logo={ETH.logo} symbol="WETH" label="on QIE" />} note="Can't pay a fee on QIE" />
        <Arrival
          good
          from={
            <span className="flex -space-x-2.5">
              {EVM_SOURCE_CHAINS.slice(0, 4).map((c) => (
                <span key={c.id} className="rounded-full ring-2 ring-[#161617]">
                  <LogoImage src={c.logo} symbol={c.name} size={36} />
                </span>
              ))}
            </span>
          }
          to={<Coin logo="/tokens/qie.webp" symbol="QIE" label="native, on QIE" />}
          note="Pays its own gas"
        />
      </div>
    </section>
  );
}

function Tile({ title, body, children, className = "" }: { title: string; body: string; children: ReactNode; className?: string }) {
  return (
    <div className={`flex flex-col justify-between gap-8 overflow-hidden rounded-[1.75rem] bg-white/[0.04] p-6 ring-1 ring-white/10 sm:p-7 ${className}`}>
      <div className="flex min-h-40 items-center justify-center">{children}</div>
      <div>
        <h3 className="font-display text-2xl font-semibold tracking-[-0.03em]">{title}</h3>
        <p className="mt-2 max-w-[40ch] text-[0.9375rem] leading-relaxed text-white/60">{body}</p>
      </div>
    </div>
  );
}

function WalletPrompt({ chainId, action, step }: { chainId: number; action: string; step: number }) {
  const chain = findChain(chainId);
  return (
    <div className="flex w-full max-w-sm items-center gap-3 rounded-2xl bg-white/[0.06] p-3 ring-1 ring-white/10">
      <span className="grid size-7 shrink-0 place-items-center rounded-full bg-white/10 font-mono text-xs">{step}</span>
      <LogoImage src={chain?.logo} symbol={chain?.name ?? ""} size={28} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium">{action}</span>
        <span className="block text-xs text-white/50">Your wallet · {chain?.name}</span>
      </span>
      <span className="rounded-full bg-white px-3 py-1 text-xs font-semibold text-[#161617]">Confirm</span>
    </div>
  );
}

/** How it works: an ink band with four tiles, each showing the piece of the app it talks about. */
export function HowItWorks({ sample }: { sample: SampleQuote | null }) {
  const qie = sample ? sample.qieOut.toLocaleString("en-US", { maximumFractionDigits: 1 }) : "124.9";
  const costs = sample?.costs ?? [{ label: "Todoku fee", usd: 0 }];
  return (
    <section id="how" className="scroll-mt-24 px-3 sm:px-4">
      <div className="dark relative isolate overflow-hidden rounded-[2.5rem] bg-[#161617] py-20 text-white sm:py-24">
        <div aria-hidden className="absolute -top-40 left-1/2 -z-10 h-80 w-[60rem] -translate-x-1/2 rounded-full bg-[radial-gradient(closest-side,rgb(255_90_31/0.25),transparent)] blur-2xl" />
        <div className="wrap">
          <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-white/50">/ How it works</p>
          <h2 className="mt-3 max-w-[22ch] font-display text-[2.4rem] font-bold leading-[0.95] tracking-[-0.045em] sm:text-[3.4rem]">
            Two signatures. <span className="text-white/45">Both yours.</span>
          </h2>
          <div className="mt-12 grid gap-3 md:grid-cols-2">
            <Tile title="Every route, priced" body="Relay brings your coin to BNB Chain or Ethereum as WQIE; QIE's own bridge turns it into QIE. Each fee is on the route before you sign.">
              <div className="w-full max-w-sm rounded-2xl bg-white/[0.06] p-4 ring-1 ring-white/15">
                <div className="flex items-center gap-3">
                  <span className="flex -space-x-1.5">
                    <LogoImage src="/providers/relay.webp" symbol="Relay" size={26} className="ring-2 ring-[#1f1f1d]" />
                    <LogoImage src="/providers/qie-bridge.webp" symbol="QIE Bridge" size={26} className="ring-2 ring-[#1f1f1d]" />
                  </span>
                  <span className="flex-1 text-sm font-semibold tabular-nums">{qie} QIE</span>
                  <span className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2 py-0.5 text-[11px]">
                    <Clock aria-hidden className="size-3" /> ~1 min
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2 py-0.5 text-[11px]">
                    <PenLine aria-hidden className="size-3" /> 2
                  </span>
                </div>
                <dl className="mt-3 flex flex-col gap-1.5 border-t border-white/10 pt-3 text-xs">
                  {costs.slice(-4).map((c) => (
                    <div key={c.label} className="flex justify-between gap-4">
                      <dt className="text-white/55">{c.label}</dt>
                      <dd className="font-mono tabular-nums">${c.usd.toFixed(2)}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            </Tile>
            <Tile title="Two signatures, both yours" body="QIE's bridge pays only the wallet that signs the release, so that step is always you. Todoku never holds your money.">
              <div className="flex w-full flex-col items-center gap-2">
                <WalletPrompt step={1} chainId={8453} action={`Send ${sample?.amountIn ?? 25} USDC`} />
                <WalletPrompt step={2} chainId={56} action={`Release ${qie} QIE`} />
              </div>
            </Tile>
            <Tile title="Gas, covered" body="Relay drops a little BNB beside your WQIE for the release. Arrive with none and the fee cover sends just enough.">
              <div className="flex items-center gap-3 rounded-full bg-white/[0.06] py-2 pl-2 pr-5 ring-1 ring-white/15">
                <span className="grid size-10 place-items-center rounded-full bg-[var(--live)] text-white">
                  <Fuel aria-hidden className="size-5" />
                </span>
                <LogoImage src={findChain(56)?.logo} symbol="BNB" size={28} />
                <span className="font-mono text-sm">+ gas for the release</span>
              </div>
            </Tile>
            <Tile title="Close the tab" body="Each transfer is saved in your browser and on the server. Activity picks it up where you stopped, on any device.">
              <div className="relative grid size-36 place-items-center">
                <svg viewBox="0 0 100 100" className="absolute inset-0 -rotate-90" aria-hidden>
                  <circle cx="50" cy="50" r="44" fill="none" stroke="rgba(255,255,255,0.1)" strokeWidth="6" />
                  <circle cx="50" cy="50" r="44" fill="none" stroke="var(--live)" strokeWidth="6" strokeLinecap="round" strokeDasharray="276" strokeDashoffset="80" />
                </svg>
                <span className="text-center">
                  <span className="block font-display text-3xl font-bold tracking-[-0.04em]">3 / 4</span>
                  <span className="text-xs text-white/50">steps done</span>
                </span>
              </div>
            </Tile>
          </div>
        </div>
      </div>
    </section>
  );
}

/** Both ways: every token QIE's bridge carries on the QIE side, each from its official contract. */
export function BothWays() {
  return (
    <section className="wrap py-20 sm:py-28">
      <div className="grid items-center gap-10 lg:grid-cols-[1fr_1.1fr]">
        <Heading eyebrow="Both ways" first="And back out." second="To any of seven chains." />
        <div className="rounded-[1.75rem] bg-card p-5 ring-1 ring-border sm:p-6">
          <p className="font-mono text-[10px] uppercase tracking-[0.1em] text-muted-foreground">From QIE · official tokens only</p>
          <ul className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3">
            {QIE_SIDE.map((t) => (
              <li key={t.symbol} className="flex items-center gap-2.5 rounded-2xl bg-secondary/60 p-2.5">
                <TokenLogo logo={t.logo} symbol={t.symbol} size={30} wrapped={t.wrapped} />
                <span className="min-w-0 flex-1 truncate text-sm font-semibold">{t.symbol}</span>
                <BadgeCheck aria-label="Official" className="size-4 shrink-0 text-success-ink" />
              </li>
            ))}
          </ul>
          <div className="mt-5 flex items-center gap-3 border-t border-border pt-5">
            <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-muted-foreground">To</span>
            <span className="flex -space-x-2">
              {EVM_SOURCE_CHAINS.map((c) => (
                <span key={c.id} title={c.name} className="rounded-full ring-2 ring-card">
                  <LogoImage src={c.logo} symbol={c.name} size={30} />
                </span>
              ))}
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}

/** The close: one line and the button, on ink. */
export function FinalCta() {
  return (
    <section className="px-3 pb-6 sm:px-4">
      <div className="dark relative isolate overflow-hidden rounded-[2.5rem] bg-[#161617] px-6 py-20 text-center text-white sm:py-28">
        <div aria-hidden className="absolute -bottom-40 left-1/2 -z-10 h-96 w-[60rem] -translate-x-1/2 rounded-full bg-[radial-gradient(closest-side,rgb(255_90_31/0.4),transparent)] blur-2xl" />
        <h2 className="mx-auto max-w-[16ch] font-display text-[2.6rem] font-bold leading-[0.95] tracking-[-0.045em] sm:text-[4.25rem]">
          Your first QIE is <span className="text-white/45">two signatures away.</span>
        </h2>
        <div className="mt-10 flex flex-wrap items-center justify-center gap-3">
          <Link href="/app" className="group inline-flex h-14 items-center gap-2 rounded-full bg-white px-8 text-[1.0625rem] font-semibold text-[#161617] transition-transform active:scale-[0.97]">
            Open app
            <ArrowRight aria-hidden className="size-5 transition-transform group-hover:translate-x-0.5" />
          </Link>
          <a href={clientEnv.NEXT_PUBLIC_TODOKU_URL} target="_blank" rel="noreferrer" className="inline-flex h-14 items-center rounded-full px-6 font-semibold text-white/80 ring-1 ring-white/20 hover:text-white">
            Then pay a bill with it
          </a>
        </div>
      </div>
    </section>
  );
}
