/* eslint-disable @next/next/no-img-element -- a local capture with its size given */
import { ArrowRight, ArrowUpRight, PlayCircle } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { DEMO_VIDEO_ID, GITHUB_URL } from "@/config/site-links";
import { BRIDGE_URL } from "@/lib/bridge";

/**
 * The demo: the recording first, then the same steps to follow live on QIE mainnet. Until the video is published
 * (DEMO_VIDEO_ID), the page says so plainly and the steps carry it: each one is a real page or transaction.
 */

export const metadata: Metadata = {
  title: "Demo",
  description: "Watch a Nigerian bill paid with QIE, held by an escrow on QIE mainnet until it arrives, or the money comes back. Then follow every step yourself.",
};

const STEPS: { title: string; body: string; href: string; cta: string; external?: boolean }[] = [
  {
    title: "Your first bill, free",
    body: "Open the app, pick Try it now, no passkey, then Send my free ₦100. Watch it go Paid → Held → Delivered, with both QIE mainnet transactions on the receipt.",
    href: "/app",
    cta: "Open the app",
  },
  {
    title: "Watch a refund come back",
    body: "Try it has three test numbers that always deliver, stay pending or fail. The failing one shows the escrow sending the money back on its own, in seconds.",
    href: "/app/try",
    cta: "Open Try it",
  },
  {
    title: "Pay by scanning",
    body: "On the review sheet, Pay from another wallet or an exchange gives the bill its own QIE address. Scan it with a phone: the page adds QIE to the wallet, then pays.",
    href: "/docs/guide/pay-without-the-app",
    cta: "How it works",
  },
  {
    title: "Bring QIE in from ten chains",
    body: "Todoku Bridge takes USDC, USDT, ETH, BNB, SOL, TRX or TON from Ethereum, Base, BNB Chain, Solana, Tron, TON and more, and lands native QIE in your wallet.",
    href: BRIDGE_URL,
    cta: "Open Todoku Bridge",
    external: true,
  },
  {
    title: "Ask your AI",
    body: "Add Todoku to Claude, ChatGPT, Claude Code or Codex. Ask for ₦500 of airtime and pay it from the card in the chat.",
    href: "/docs/guide/ai-apps",
    cta: "Set it up",
  },
  {
    title: "Check every number",
    body: "The scorecard counts every finished order against the escrow's own events; MAINNET.md lists every QIE mainnet transaction with its explorer link.",
    href: "/scorecard",
    cta: "Open the scorecard",
  },
];

export default function DemoPage() {
  return (
    <div className="wrap space-y-10 pb-16 pt-6">
      <header className="max-w-2xl space-y-3">
        <h1 className="font-display text-4xl font-semibold tracking-[-0.04em] md:text-5xl">Demo</h1>
        <p className="text-lg text-muted-foreground">
          A Nigerian bill paid with QIE, held by an escrow on QIE mainnet until the provider confirms it, or the money comes
          back. Then the same steps, live, for you to follow.
        </p>
      </header>

      <section aria-label="Demo video" className="overflow-hidden rounded-[28px] border border-border bg-card">
        {DEMO_VIDEO_ID ? (
          <div className="relative aspect-video">
            <iframe
              src={`https://www.youtube-nocookie.com/embed/${DEMO_VIDEO_ID}?rel=0`}
              title="Todoku demo"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
              className="absolute inset-0 size-full"
            />
          </div>
        ) : (
          <div className="grid md:grid-cols-[1.4fr_1fr]">
            <img
              src="/demo/cover.webp"
              width={2560}
              height={1600}
              alt="The Todoku app on QIE mainnet: Your first bill is on us with Send my free ₦100, the wallet's total, Receive and its assets on QIE"
              className="aspect-[16/10] w-full object-cover object-left-top"
            />
            <div className="flex flex-col justify-center gap-3 p-6">
              <p className="inline-flex items-center gap-2 font-semibold">
                <PlayCircle className="size-5" /> The video is on its way
              </p>
              <p className="text-sm text-muted-foreground">
                Everything it shows is live now on QIE mainnet: start with your free bill below, and every step after it is a
                real page or a real transaction.
              </p>
              <Link href="/app" className="lp-btn lp-btn-primary mt-1 w-fit px-5">
                Try it free <ArrowRight className="size-4" />
              </Link>
            </div>
          </div>
        )}
      </section>

      <section aria-labelledby="follow" className="space-y-4">
        <h2 id="follow" className="font-display text-2xl font-semibold tracking-[-0.03em]">
          Follow it yourself
        </h2>
        <ol className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
          {STEPS.map((step, i) => (
            <li key={step.title} className="flex flex-col gap-3 rounded-[24px] border border-border bg-card p-5">
              <span className="font-mono text-xs text-muted-foreground">{String(i + 1).padStart(2, "0")}</span>
              <p className="font-semibold">{step.title}</p>
              <p className="flex-1 text-sm text-muted-foreground">{step.body}</p>
              {step.external ? (
                <a href={step.href} className="inline-flex min-h-10 items-center gap-1 text-sm font-semibold">
                  <span className="lp-link">{step.cta}</span> <ArrowUpRight className="size-4" />
                </a>
              ) : (
                <Link href={step.href} className="inline-flex min-h-10 items-center gap-1 text-sm font-semibold">
                  <span className="lp-link">{step.cta}</span> <ArrowRight className="size-4" />
                </Link>
              )}
            </li>
          ))}
        </ol>
        <p className="text-sm text-muted-foreground">
          The code, the contracts and every mainnet transaction are open:{" "}
          <a href={GITHUB_URL} target="_blank" rel="noreferrer" className="font-semibold text-foreground underline-offset-4 hover:underline">
            Todoku on GitHub
          </a>{" "}
          ·{" "}
          <a href={`${GITHUB_URL}/blob/main/MAINNET.md`} target="_blank" rel="noreferrer" className="font-semibold text-foreground underline-offset-4 hover:underline">
            MAINNET.md
          </a>
          .
        </p>
      </section>
    </div>
  );
}
