"use client";

import { Plus } from "lucide-react";
import { Accordion } from "radix-ui";

const QUESTIONS = [
  {
    q: "What does it cost?",
    a: "Nothing from Todoku. You pay the route's own fees (Relay, QIE's bridge, QIEDEX's 0.3% pool fee) and network gas, and every one of them is on the route before you sign.",
  },
  {
    q: "Why do I sign more than once?",
    a: "Each chain asks for its own signature: your send where the coin is, then the release on QIE's own bridge, which pays only the wallet that signs it. That is also why nobody else can take it. A swap on QIE takes one or two.",
  },
  {
    q: "Does Todoku ever hold my money?",
    a: "No. Relay delivers to your own address and QIE's bridge pays your own address. Todoku's server reads the chain to show you where things are, and its fee-cover wallet only ever sends you a small network fee.",
  },
  {
    q: "What if a step fails or I close the tab?",
    a: "If Relay can't fill a step, it sends the coin back on the chain that step left from. Everything else waits at your own address: Activity shows the transfer on any device, and Continue picks it up.",
  },
  {
    q: "Can I swap between QIE's own tokens?",
    a: "Yes, on QIE itself. QIE and WQIE wrap and unwrap 1:1, and QIE, WQIE, QUSDC, wUSDC.eth and wUSDT.eth swap through QIEDEX. WBNB and WETH have no QIEDEX pool yet: pick BNB on BNB Chain or ETH on Ethereum to send them home.",
  },
  {
    q: "Which wallets and chains?",
    a: "Any EVM wallet (QIE Wallet, MetaMask, Rabby, WalletConnect) on Ethereum, BNB Chain, Base, Arbitrum, Optimism, Polygon and Avalanche. Solana, Tron and TON are next, each with its own wallet.",
  },
] as const;

/** Six questions, one open at a time. */
export function Faq() {
  return (
    <section id="faq" className="wrap scroll-mt-24 py-20 sm:py-28">
      <div className="grid gap-10 lg:grid-cols-[1fr_1.6fr]">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-muted-foreground">/ FAQ</p>
          <h2 className="mt-3 font-display text-[2.4rem] font-bold leading-[0.95] tracking-[-0.045em] sm:text-[3.4rem]">
            Asked <span className="text-second">often.</span>
          </h2>
        </div>
        <Accordion.Root type="single" collapsible defaultValue="0" className="flex flex-col gap-2">
          {QUESTIONS.map((item, i) => (
            <Accordion.Item key={item.q} value={String(i)} className="overflow-hidden rounded-3xl bg-card ring-1 ring-border">
              <Accordion.Header>
                <Accordion.Trigger className="group flex w-full items-center justify-between gap-4 px-5 py-4 text-left text-[1.0625rem] font-semibold">
                  {item.q}
                  <Plus aria-hidden className="size-5 shrink-0 text-muted-foreground transition-transform duration-200 group-data-[state=open]:rotate-45" />
                </Accordion.Trigger>
              </Accordion.Header>
              <Accordion.Content className="overflow-hidden data-[state=closed]:animate-accordion-up data-[state=open]:animate-accordion-down">
                <p className="max-w-[60ch] px-5 pb-5 text-[0.9375rem] leading-relaxed text-muted-foreground">{item.a}</p>
              </Accordion.Content>
            </Accordion.Item>
          ))}
        </Accordion.Root>
      </div>
    </section>
  );
}
