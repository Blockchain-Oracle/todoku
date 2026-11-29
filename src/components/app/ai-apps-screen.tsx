"use client";

import { ArrowRight, BookmarkCheck, Gauge, ListChecks, ReceiptText, Search, ShieldCheck } from "lucide-react";
import Link from "next/link";

import { AiShowcase } from "@/components/landing/ai-showcase";
import { mcpEndpoint } from "@/mcp/url";

import { ConnectedAppsCard } from "./connected-apps-card";

/**
 * AI apps, a place of its own: watch a real request run through Claude, ChatGPT, Claude Code or Codex, see the one
 * step that adds Todoku to that app, then what your AI can do once it's in, and the apps connected to your wallet.
 */

const CAN = [
  { icon: Search, title: "Find the bill", body: "Every network, disco, TV and exam, with plans and prices." },
  { icon: ShieldCheck, title: "Check the number", body: "The meter or smartcard holder’s name before anyone pays." },
  { icon: ReceiptText, title: "Price it and show the card", body: "The Todoku card with the price in QIE, a QR and Open to pay." },
  { icon: Gauge, title: "Follow it to Delivered", body: "The same card moves from waiting to paid to delivered." },
  { icon: BookmarkCheck, title: "Use your saved numbers", body: "Once you connect it to your wallet, “mum’s MTN” just works." },
  { icon: ListChecks, title: "Read your bills", body: "What you paid, what’s on its way, and its token or PIN." },
];

export function AiAppsScreen() {
  return (
    <div data-wide className="space-y-8 pb-4">
      <header>
        <h1 className="font-display text-[2.1rem] font-semibold leading-none tracking-[-0.045em]">AI apps</h1>
        <p className="mt-2 max-w-2xl text-muted-foreground">
          Ask Claude, ChatGPT, Claude Code or Codex for a bill. It prices it, checks the number and shows the Todoku card. Only your own wallet can pay
          it; the AI never touches the money.
        </p>
      </header>

      <section className="overflow-hidden rounded-[32px] bg-ink px-5 pb-6 pt-1 text-ink-foreground sm:px-10 sm:pb-10">
        <AiShowcase url={mcpEndpoint()} />
      </section>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] lg:items-start">
        <section className="rounded-[28px] border border-border bg-card p-5 sm:p-6">
          <h2 className="font-display text-xl font-semibold tracking-[-0.03em]">What your AI can do</h2>
          <ul className="mt-4 grid gap-4 sm:grid-cols-2">
            {CAN.map(({ icon: Icon, title, body }) => (
              <li key={title} className="flex gap-3">
                <span className="grid size-9 shrink-0 place-items-center rounded-full bg-wash">
                  <Icon className="size-4" />
                </span>
                <span>
                  <span className="block text-sm font-semibold">{title}</span>
                  <span className="block text-[13px] text-muted-foreground">{body}</span>
                </span>
              </li>
            ))}
          </ul>
          <Link href="/docs/guide/ai-apps" className="mt-5 inline-flex items-center gap-1.5 text-sm font-semibold">
            Set it up, app by app <ArrowRight className="size-3.5" />
          </Link>
        </section>
        <ConnectedAppsCard variant="connections" />
      </div>
    </div>
  );
}
