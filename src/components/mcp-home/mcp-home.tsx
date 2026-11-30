/* eslint-disable @next/next/no-img-element -- pre-sized WebP captures and SVG logos served from public/ */
import { ArrowRight, ArrowUpRight } from "lucide-react";
import type { ReactNode } from "react";

import { Themed } from "@/components/docs/cards";
import { Wordmark } from "@/components/site/wordmark";
import { BRIDGE_URL } from "@/lib/bridge";
import { type AiApp, aiApps, pluginMarketplace } from "@/mcp/apps";

import { CopyText } from "./copy-text";

/**
 * mcp.todokupay.xyz: how to add Todoku to an AI app, what to ask, and what the two cards do in the chat. It sits on the
 * MCP's own host, so every link to the rest of Todoku is absolute (the site's own nav and footer use paths that, here,
 * would land back on this page). Order: add → ask → in the chat → the tools → good to know.
 */

const LINE = "Pay Nigerian bills with QIE, and bridge to QIE from ten chains.";

const ASKS: { group: string; items: string[] }[] = [
  {
    group: "Bills",
    items: [
      "Top up my mum’s MTN, 0803 123 4567, with ₦1,000",
      "Pay ₦5,000 on my Ikeja Electric prepaid meter 45031234567",
      "Renew DStv Compact on smartcard 7023456789",
      "2GB of Airtel data for 0802 345 6789",
    ],
  },
  {
    group: "Bridge",
    items: ["Bridge 20 USDC from Base to QIE", "How much QIE do I get for 0.5 SOL?", "Where’s my bridge transfer now?"],
  },
  { group: "Signed in", items: ["What did I pay last week?", "Pay the usual to my saved Ikeja meter"] },
];

const TOOLS: { name: string; what: string }[] = [
  { name: "list_services", what: "What Todoku pays: airtime, data, electricity, TV and exam PINs, with each one’s plans." },
  { name: "verify_recipient", what: "The name on a meter, smartcard or JAMB profile, and its minimum, before anyone pays." },
  { name: "quote", what: "A pay link and its card, priced in QIE. Or, for an agent’s own wallet, the transactions to sign." },
  { name: "order_status", what: "Where a bill stands, from Waiting for payment to Delivered (or Refunded)." },
  { name: "cancel_bill", what: "Calls off a pay link nobody has paid." },
  { name: "my_orders", what: "Your bills, once you’ve connected Todoku with your wallet." },
  { name: "my_recipients", what: "Your saved numbers, meters and smartcards." },
  { name: "bridge_quote", what: "Every route from any token on ten chains into QIE, and the Todoku Bridge card." },
  { name: "bridge_status", what: "Where a bridge transfer stands, step by step." },
];

const FAQ: { q: string; a: ReactNode }[] = [
  {
    q: "Which apps show the cards?",
    a: "Claude on the web and desktop, ChatGPT in developer mode, VS Code, Cursor and Goose draw them. Claude Code, Codex and Gemini CLI give the same answers as text, with the pay link and the bridge link.",
  },
  {
    q: "Can the AI spend my money?",
    a: "No. It prices the bill or the transfer and draws the card. Only your own wallet signs, on the pay page or in the card’s wallet step, and Todoku never asks for a private key.",
  },
  {
    q: "Why does a bill open a pay page?",
    a: "Chat apps don’t take payments inside their cards, so Open to pay (or the QR) takes you to Todoku’s pay page for your wallet’s one signature. The money waits in an escrow on QIE until the bill arrives, and comes back on its own if it doesn’t.",
  },
  {
    q: "What are Test bills?",
    a: "Until Todoku’s live access with its bill provider opens, bills go through the provider’s test system and say so on the card. Your QIE and the escrow are real, on QIE mainnet.",
  },
  {
    q: "The wallet code doesn’t connect",
    a: "Scan it with the wallet app on your phone (MetaMask, Trust, Rainbow or any WalletConnect wallet). A code lasts a few minutes; Back, then Connect wallet, gives a new one. Solana, Tron and TON wallets connect on Todoku Bridge’s page, which the card opens for you.",
  },
  {
    q: "Can an agent pay with its own wallet?",
    a: "Yes. Pass payer to quote and you get the unsigned transactions to sign within the quote’s lifetime, instead of a pay link.",
  },
  {
    q: "Do I have to sign in?",
    a: "No. Signing in (with your wallet, in the AI app’s own sign-in window) only adds your past bills and saved recipients. A sign-in never moves money.",
  },
];

function Header({ appUrl, claudeAdd }: { appUrl: string; claudeAdd: string }) {
  const links = [
    { href: `${appUrl}/#pay`, label: "Pay bills" },
    { href: BRIDGE_URL, label: "Bridge" },
    { href: `${appUrl}/docs/guide/ai-apps`, label: "Docs" },
  ];
  return (
    <header className="sticky top-0 z-40 border-b border-border bg-background pt-[env(safe-area-inset-top)]">
      <nav aria-label="Main" className="wrap flex h-16 items-center gap-2">
        <a href={appUrl} aria-label="Todoku home" className="mr-auto flex min-h-11 items-center gap-2.5">
          <Wordmark />
          <span className="rounded-full bg-muted px-2 py-0.5 font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-muted-foreground">MCP</span>
        </a>
        <ul className="hidden items-center md:flex">
          {links.map((link) => (
            <li key={link.label}>
              <a href={link.href} className="flex min-h-11 items-center rounded-full px-3 text-[15px] font-medium text-muted-foreground transition-colors hover:text-foreground">
                <span className="lp-link">{link.label}</span>
              </a>
            </li>
          ))}
        </ul>
        <a href={claudeAdd} target="_blank" rel="noreferrer" className="lp-btn lp-btn-primary px-4 min-[380px]:px-5">
          Add to Claude <ArrowRight className="hidden size-4 min-[380px]:block" />
        </a>
      </nav>
    </header>
  );
}

function Label({ children }: { children: ReactNode }) {
  return <p className="font-mono text-[12px] font-medium uppercase tracking-[0.1em] text-[#c2410c] dark:text-[#ff8a5c]">{children}</p>;
}

function AppTile({ app, url }: { app: AiApp; url: string }) {
  return (
    <li className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4">
      <div className="flex items-center gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl border border-border bg-white">
          <img src={app.logo} alt="" width={20} height={20} className="size-5" />
        </span>
        <p className="font-semibold text-foreground">{app.name}</p>
        <span
          className={
            app.shows === "card"
              ? "ml-auto shrink-0 rounded-full bg-[#dbe9d4] px-2.5 py-1 text-[12px] font-semibold text-[#1e7a4e] dark:bg-[#1f2e25] dark:text-[#5bc18a]"
              : "ml-auto shrink-0 rounded-full bg-muted px-2.5 py-1 text-[12px] font-semibold text-muted-foreground"
          }
        >
          {app.shows === "card" ? "Cards" : "Text"}
        </span>
      </div>
      <p className="text-[13.5px] leading-snug text-muted-foreground">{app.how}</p>
      <div className="mt-auto">
        {app.add ? (
          <a href={app.add} target={app.add.startsWith("http") ? "_blank" : undefined} rel="noreferrer" className="lp-btn lp-btn-quiet h-10 w-full justify-between border border-border px-4 text-[14px]">
            Add to {app.name} <ArrowUpRight aria-hidden className="size-4" />
          </a>
        ) : (
          <CopyText text={app.command ?? url} label={app.command ? `Copy the ${app.name} command` : "Copy the connector address"} />
        )}
      </div>
    </li>
  );
}

export function McpHome({ appUrl, mcpUrl }: { appUrl: string; mcpUrl: string }) {
  const apps = aiApps(mcpUrl);
  const claudeAdd = apps.find((a) => a.id === "claude")!.add!;
  const plugin = `/plugin install todoku --marketplace ${pluginMarketplace(mcpUrl)}`;
  return (
    <>
      <Header appUrl={appUrl} claudeAdd={claudeAdd} />
      <main id="main" tabIndex={-1} className="flex-1 outline-none">
        {/* Hero: what it is, the address, one click for the apps that have one; the bill card as it shows in a chat. */}
        <section className="wrap grid items-center gap-12 pb-20 pt-14 lg:grid-cols-[1.05fr_1fr] lg:gap-16 lg:pt-20">
          <div>
            <Label>Todoku in your AI app</Label>
            <h1 className="mt-4 font-display text-[clamp(40px,2rem+3vw,68px)] font-medium leading-[1.02] tracking-[-0.04em] text-balance">
              Ask your AI. Approve in your wallet.
            </h1>
            <p className="lp-lead mt-5 max-w-xl">
              {LINE} Ask in plain words: the Todoku card shows up in the chat, and you sign in your own wallet.
            </p>
            <CopyText text={mcpUrl} label="Copy the connector address" className="mt-8 max-w-xl" />
            <div className="mt-4 flex flex-wrap gap-2">
              <a href={claudeAdd} target="_blank" rel="noreferrer" className="lp-btn lp-btn-primary">
                Add to Claude <ArrowRight aria-hidden className="size-4" />
              </a>
              {apps
                .filter((a) => a.id === "cursor" || a.id === "vscode")
                .map((a) => (
                  <a key={a.id} href={a.add} target={a.add?.startsWith("http") ? "_blank" : undefined} rel="noreferrer" className="lp-btn lp-btn-quiet border border-border">
                    <span className="grid size-6 place-items-center rounded-md bg-white ring-1 ring-border">
                      <img src={a.logo} alt="" width={14} height={14} className="size-3.5" />
                    </span>
                    {a.name}
                  </a>
                ))}
            </div>
          </div>
          <figure className="mx-auto w-full max-w-[520px]">
            <Themed name="bill-quote" alt="The Todoku card in a chat: MTN airtime, ₦500 to a phone, with Pay ₦500, Send QIE from any wallet or an exchange, and the escrow line" className="w-full drop-shadow-[0_24px_48px_rgba(22,22,23,0.12)]" />
          </figure>
        </section>

        {/* Add: three steps beside every app, each with its own one click or one command. */}
        <section id="add" className="border-t border-border bg-[var(--sand)] py-20 dark:bg-card">
          <div className="wrap grid gap-12 lg:grid-cols-[0.75fr_1.25fr] lg:gap-14">
            <div>
              <Label>Add Todoku</Label>
              <h2 className="lp-h2 mt-3">One address. Any AI app.</h2>
              <ol className="mt-8 grid gap-6">
                {[
                  { t: "Copy the address", d: "It works in every app below. Nothing to install, no key to make." },
                  { t: "Add it in your app", d: "One click for Claude, Cursor and VS Code; one command for Claude Code, Codex and Gemini CLI." },
                  { t: "Sign in, if you like", d: "Optional: connect your wallet to see your bills and saved recipients. A sign-in never moves money." },
                ].map((step, i) => (
                  <li key={step.t} className="grid grid-cols-[32px_1fr] gap-3">
                    <span className="grid size-8 place-items-center rounded-full bg-foreground font-mono text-[13px] font-semibold text-background">{i + 1}</span>
                    <div>
                      <p className="font-semibold text-foreground">{step.t}</p>
                      <p className="mt-1 text-[15px] leading-relaxed text-muted-foreground">{step.d}</p>
                    </div>
                  </li>
                ))}
              </ol>
              <div className="mt-8 grid gap-2">
                <p className="text-[13px] font-medium text-muted-foreground">Claude Code, as a plugin:</p>
                <CopyText text={plugin} label="Copy the plugin command" />
              </div>
            </div>
            <ul className="grid content-start gap-3 sm:grid-cols-2">
              {apps.map((app) => (
                <AppTile key={app.id} app={app} url={mcpUrl} />
              ))}
            </ul>
          </div>
        </section>

        {/* Ask: what people say; the AI picks the tools. */}
        <section id="ask" className="wrap py-20">
          <div className="lp-head">
            <div>
              <Label>Ask</Label>
              <h2 className="lp-h2 mt-3">Say it the way you would to a friend.</h2>
            </div>
            <p className="lp-lead">Your AI picks the biller, checks the number or the meter, and prices it in QIE. For the bridge, it prices every route from where your money is now.</p>
          </div>
          <div className="mt-10 grid gap-8 md:grid-cols-3">
            {ASKS.map((group) => (
              <div key={group.group}>
                <p className="text-[13px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">{group.group}</p>
                <ul className="mt-3 grid gap-2">
                  {group.items.map((ask) => (
                    <li key={ask} className="rounded-2xl border border-border bg-card px-4 py-3 text-[15px] leading-snug text-foreground">
                      “{ask}”
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </section>

        {/* In the chat: the two cards, each told with its own captures. */}
        <section id="cards" className="border-t border-border py-20">
          <div className="wrap">
            <div className="lp-head">
              <div>
                <Label>In the chat</Label>
                <h2 className="lp-h2 mt-3">Two cards. You approve every step.</h2>
              </div>
              <p className="lp-lead">The bill card changes in place before anyone pays. The bridge card connects your own wallet by QR and follows the transfer until the QIE lands.</p>
            </div>
            <ol className="mt-14 grid gap-16">
              {[
                {
                  eyebrow: "Bills",
                  title: "Change it, then pay right there",
                  text: "Tap the biller, the amount, the number, the plan or the note to change it right on the card, priced live in QIE. Pay scans your phone's wallet in; or send QIE to the bill's own address. The card follows the bill to Delivered.",
                  src: "bill-pay",
                  alt: "The bill card's Pay: a wallet code to scan, then Send QIE from any wallet or an exchange",
                },
                {
                  eyebrow: "Bridge",
                  title: "Every route, priced",
                  text: "From USDC on Base, ETH, BNB, SOL, TRX or TON, the card prices every route into QIE: what you get, the time, the fees and how many signatures. Change the token or the amount right there.",
                  src: "bridge-quote",
                  alt: "The Todoku Bridge card: 25 USDC on Base to about 149 QIE, two routes",
                },
                {
                  eyebrow: "Bridge",
                  title: "Connect your own wallet",
                  text: "Scan the code with MetaMask, Trust, Rainbow or any WalletConnect wallet. You approve the deposit, then the release; Todoku never holds the money or a key.",
                  src: "bridge-connect",
                  alt: "The bridge card's wallet code, with the wallets that read it",
                },
                {
                  eyebrow: "Bridge",
                  title: "Followed until it lands",
                  text: "Each step with its transaction: the deposit, Relay’s move, the release on BNB Chain, and the QIE on QIE. Ask your AI where a transfer is and the card opens on it.",
                  src: "bridge-track",
                  alt: "A bridge transfer, step by step, waiting for its release",
                },
              ].map((step, i) => (
                <li key={step.src} className="grid items-center gap-8 md:grid-cols-2 md:gap-14">
                  <div className={i % 2 ? "md:order-2" : undefined}>
                    <Label>{step.eyebrow}</Label>
                    <h3 className="mt-2 font-display text-[26px] font-medium tracking-[-0.03em]">{step.title}</h3>
                    <p className="mt-3 max-w-md text-[16px] leading-relaxed text-muted-foreground">{step.text}</p>
                  </div>
                  <Themed name={step.src} alt={step.alt} width={480} className="mx-auto w-full" />
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* The tools the AI sees (the cards call a few of their own). */}
        <section id="tools" className="border-t border-border bg-[var(--sand)] py-20 dark:bg-card">
          <div className="wrap">
            <div className="lp-head">
              <div>
                <Label>The tools</Label>
                <h2 className="lp-h2 mt-3">Nine tools your AI can call.</h2>
              </div>
              <p className="lp-lead">The cards call a few more of their own, to change a bill or read the chain; your AI doesn’t see those.</p>
            </div>
            <dl className="mt-10 grid gap-x-10 gap-y-1 md:grid-cols-2">
              {TOOLS.map((tool) => (
                <div key={tool.name} className="grid gap-1 border-b border-border py-4 sm:grid-cols-[170px_1fr] sm:gap-4">
                  <dt className="font-mono text-[14px] font-medium text-foreground">{tool.name}</dt>
                  <dd className="text-[15px] leading-relaxed text-muted-foreground">{tool.what}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        {/* Good to know. */}
        <section id="faq" className="wrap grid gap-10 py-20 lg:grid-cols-[0.8fr_1.2fr] lg:gap-16">
          <div>
            <Label>Good to know</Label>
            <h2 className="lp-h2 mt-3">Questions people ask first.</h2>
            <p className="lp-lead mt-4">
              The full guide is in the{" "}
              <a href={`${appUrl}/docs/guide/ai-apps`} className="font-semibold text-foreground underline underline-offset-4">
                docs
              </a>
              .
            </p>
          </div>
          <div className="divide-y divide-border border-y border-border">
            {FAQ.map((item) => (
              <details key={item.q} className="group py-1">
                <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 text-[16px] font-semibold text-foreground [&::-webkit-details-marker]:hidden">
                  {item.q}
                  <span aria-hidden className="text-xl text-muted-foreground transition-transform group-open:rotate-45">
                    +
                  </span>
                </summary>
                <p className="pb-5 text-[15px] leading-relaxed text-muted-foreground">{item.a}</p>
              </details>
            ))}
          </div>
        </section>
      </main>
      <footer className="border-t border-border">
        <div className="wrap flex flex-col gap-6 py-10 md:flex-row md:items-center md:justify-between">
          <div>
            <a href={appUrl} aria-label="Todoku home">
              <Wordmark />
            </a>
            <p className="mt-2 text-[14px] text-muted-foreground">{LINE}</p>
          </div>
          <ul className="flex flex-wrap gap-x-6 gap-y-2 text-[14px] font-medium text-muted-foreground">
            <li>
              <a className="lp-link hover:text-foreground" href={`${appUrl}/app`}>
                Pay a bill
              </a>
            </li>
            <li>
              <a className="lp-link hover:text-foreground" href={BRIDGE_URL}>
                Todoku Bridge
              </a>
            </li>
            <li>
              <a className="lp-link hover:text-foreground" href={`${appUrl}/docs/guide/ai-apps`}>
                Docs
              </a>
            </li>
            <li>
              <a className="lp-link hover:text-foreground" href={`${appUrl}/scorecard`}>
                Scorecard
              </a>
            </li>
          </ul>
        </div>
      </footer>
    </>
  );
}
