/* eslint-disable @next/next/no-img-element -- token, chain and exchange marks (local or the bridge's sources) */
"use client";

import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDownLeft, ArrowUpRight, ChevronDown, RefreshCw, Wallet as WalletIcon, Zap } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { encodeFunctionData, parseAbi } from "viem";

import { Button } from "@/components/ui/button";
import { FormError } from "@/components/ui/form-error";
import { Skeleton } from "@/components/ui/skeleton";
import { useConnection } from "@/hooks/use-connection";
import { type Currency, formatMoney, formatUsd, setCurrency, useCurrency } from "@/hooks/use-currency";
import { useTxFlow } from "@/hooks/use-tx-flow";
import { bridgeLink } from "@/lib/bridge";
import { formatNaira, formatToken } from "@/lib/format";
import { historyQuery } from "@/lib/query-keys";
import { cn } from "@/lib/utils";
import type { Holding, Holdings } from "@/server/wallet/holdings";

import { useShell } from "./app-shell";
import { EmptyState } from "./empty-state";
import { OrderRow } from "./orders/order-row";
import { ReceivePanel } from "./receive-panel";
import { SignInCard } from "./sign-in-card";
import { TrialCard } from "./trial-card";
import { trialQuery, walletQuery } from "./wallet-queries";

/**
 * Wallet, the app's home (NEAR Business's Assets page): your free first bill or what's on its way, the total in
 * naira or dollars, your address ready to receive beside it, what you hold (every official QIE token one tap away),
 * and the two other ways QIE gets here. QIE and QUSDC pay bills; WQIE unwraps in one step; coins bridged from other chains swap
 * to QIE first (rule 4).
 */

const EXCHANGES = [
  {
    name: "LBank",
    logo: "/exchanges/lbank.png",
    url: "https://www.lbank.com/trade/qie_usdt",
    note: "QIE network",
  },
  {
    name: "XT.COM",
    logo: "/exchanges/xt.png",
    url: "https://www.xt.com/en/trade/qie_usdt",
    note: "QIE network · min 62.5 QIE",
  },
  {
    name: "MEXC",
    logo: "/exchanges/mexc.png",
    url: "https://www.mexc.com/exchange/QIE_USDT",
    note: "Check it says QIE",
  },
  {
    name: "BingX",
    logo: "/exchanges/bingx.png",
    url: "https://bingx.com/en/spot/QIEUSDT",
    note: "Check it says QIE",
  },
];

const CHAINS = [
  { name: "Ethereum", logo: "https://assets.relay.link/icons/1/light.png" },
  { name: "Base", logo: "https://assets.relay.link/icons/8453/light.png" },
  {
    name: "BNB Chain",
    logo: "https://assets.relay.link/icons/currencies/bnb.png",
  },
  {
    name: "Solana",
    logo: "https://assets.relay.link/icons/792703809/light.png",
  },
  {
    name: "USDC",
    logo: "https://coin-images.coingecko.com/coins/images/6319/large/usdc.png",
  },
  {
    name: "USDT",
    logo: "https://coin-images.coingecko.com/coins/images/325/large/Tether.png",
  },
];

const WQIE_WITHDRAW = parseAbi(["function withdraw(uint256 wad)"]);

const held = (t: Holding) => t.balance !== null && BigInt(t.balance) > 0n;

export function WalletScreen() {
  const { address } = useConnection();
  const wallet = useQuery({
    ...walletQuery(address),
    enabled: Boolean(address),
  });

  if (!address) {
    return (
      <div className="space-y-4 pb-4">
        <h1 className="font-display text-3xl font-semibold tracking-[-0.04em]">Wallet</h1>
        <SignInCard title="Sign in to see your wallet" body="Your QIE address, what you hold, and every way to add more." />
      </div>
    );
  }

  return (
    <div className="space-y-8 pb-4" data-wide>
      <h1 className="sr-only">Wallet</h1>
      <WalletBanner address={address} />
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <BalanceCard wallet={wallet.data} pending={wallet.isPending} address={address} />
        <section className="hidden rounded-[28px] border border-border bg-card p-6 lg:block">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="font-display text-xl font-semibold tracking-[-0.03em]">Receive</h2>
            <span className="font-mono text-[11px] uppercase tracking-[0.08em] text-muted-foreground">QIE mainnet</span>
          </div>
          <ReceivePanel address={address} layout="side" />
        </section>
      </div>

      <Assets
        wallet={wallet.data}
        pending={wallet.isPending}
        error={wallet.isError}
        fetching={wallet.isFetching}
        refetch={() => void wallet.refetch()}
        address={address}
      />

      <AddQie address={address} />
    </div>
  );
}

/** The top of the wallet: your free first bill while it's on offer, else the bills still on their way. */
function WalletBanner({ address }: { address: string }) {
  const trial = useQuery(trialQuery());
  const active = useInfiniteQuery(historyQuery(address, "active"));
  if (trial.data?.open && !trial.data.used) return <TrialCard />;
  const items = active.data?.pages[0]?.items.slice(0, 3) ?? [];
  if (!items.length) return null;
  return (
    <section className="rounded-[28px] border border-border bg-card p-2">
      <p className="px-4 pb-1 pt-3 text-sm font-semibold">On its way</p>
      <ul>
        {items.map((item) => (
          <li key={item.id}>
            <OrderRow item={item} when="date" />
          </li>
        ))}
      </ul>
    </section>
  );
}

function CurrencySwitch({ currency }: { currency: Currency }) {
  return (
    <div role="radiogroup" aria-label="Show amounts in" className="flex rounded-full bg-white/10 p-0.5 font-mono text-[11px] font-semibold">
      {(["NGN", "USD"] as const).map((c) => (
        <button
          key={c}
          type="button"
          role="radio"
          aria-checked={currency === c}
          onClick={() => setCurrency(c)}
          className={cn(
            "rounded-full px-2.5 py-1 transition-colors",
            currency === c ? "bg-ink-foreground text-ink" : "text-ink-foreground/60 hover:text-ink-foreground",
          )}
        >
          {c === "NGN" ? "₦ NGN" : "$ USD"}
        </button>
      ))}
    </div>
  );
}

function BalanceCard({ wallet, pending, address }: { wallet: Holdings | undefined; pending: boolean; address: `0x${string}` }) {
  const currency = useCurrency();
  const { openReceive } = useShell();
  const total = wallet ? formatMoney(currency, { ngn: wallet.totalNgn, usd: wallet.totalUsd }) : pending ? null : "—";
  const other = wallet
    ? formatMoney(currency === "NGN" ? "USD" : "NGN", {
        ngn: wallet.totalNgn,
        usd: wallet.totalUsd,
      })
    : null;

  return (
    <section className="relative flex flex-col overflow-hidden rounded-[28px] bg-ink p-6 text-ink-foreground sm:p-7">
      <div aria-hidden className="pointer-events-none absolute -right-24 -top-24 size-72 rounded-full bg-live/20 blur-[90px]" />
      <div className="relative flex items-center justify-between gap-3">
        <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-ink-foreground/60">Total on QIE</p>
        <CurrencySwitch currency={currency} />
      </div>
      <div className="amount relative mt-3 font-display text-5xl font-semibold tracking-[-0.05em] sm:text-6xl">
        {total ?? <Skeleton className="h-14 w-48 bg-white/10" />}
      </div>
      <p className="amount relative mt-1 text-sm text-ink-foreground/60">{other && other !== "—" ? `≈ ${other}` : " "}</p>

      {wallet ? <ReadyToPay wallet={wallet} currency={currency} /> : null}

      {/* Phones: three round actions side by side, like a bank app. Wider screens: labelled buttons (Receive sits beside). */}
      <div className="relative mt-auto grid grid-cols-3 gap-2 pt-7 sm:flex sm:flex-wrap">
        <Button variant="secondary" onClick={openReceive} className={cn(ACTION, "lg:hidden")}>
          <ArrowDownLeft className="size-5 sm:size-4" /> Receive
        </Button>
        <Button asChild variant="secondary" className={ACTION}>
          <a href={bridgeLink({ to: "QIE", recipient: address })} target="_blank" rel="noreferrer">
            <ArrowUpRight className="size-5 sm:size-4" /> <span className="sm:hidden">Bring in</span>
            <span className="hidden sm:inline">From another chain</span>
          </a>
        </Button>
        <Button asChild variant="secondary" className={ACTION}>
          <Link href="/app/pay">
            <Zap className="size-5 sm:size-4" /> Pay a bill
          </Link>
        </Button>
      </div>
    </section>
  );
}

const ACTION = "h-auto flex-col gap-1.5 rounded-2xl py-3 text-[13px] sm:h-11 sm:flex-row sm:gap-2 sm:rounded-full sm:py-0 sm:text-sm";

/** What the total can do today: what pays bills as it is, and what needs one step (unwrap or swap) first. */
function ReadyToPay({ wallet, currency }: { wallet: Holdings; currency: Currency }) {
  const sum = (pick: (t: Holding) => boolean) => {
    const rows = wallet.tokens.filter(pick);
    return {
      ngn: rows.reduce((s, t) => s + (t.ngn ?? 0), 0),
      usd: rows.reduce((s, t) => s + (t.usd ?? 0), 0),
    };
  };
  const ready = sum((t) => t.use === "pays");
  const step = sum((t) => t.use !== "pays");
  return (
    <dl className="relative mt-6 grid grid-cols-2 gap-2">
      <div className="rounded-2xl bg-white/[0.07] p-3.5">
        <dt className="text-xs text-ink-foreground/60">Ready to pay bills</dt>
        <dd className="amount mt-1 text-lg font-semibold">{formatMoney(currency, ready)}</dd>
      </div>
      <div className="rounded-2xl bg-white/[0.07] p-3.5">
        <dt className="text-xs text-ink-foreground/60">Needs a step first</dt>
        <dd className="amount mt-1 text-lg font-semibold">{step.usd > 0 ? formatMoney(currency, step) : "Nothing"}</dd>
      </div>
    </dl>
  );
}

const USE_LABEL: Record<Holding["use"], { text: string; tone: string }> = {
  pays: { text: "Pays bills", tone: "bg-mint text-success-ink" },
  unwrap: { text: "Unwrap to pay", tone: "bg-butter/70 text-foreground" },
  swap: { text: "Swap to pay", tone: "bg-muted text-muted-foreground" },
};

function Assets({
  wallet,
  pending,
  error,
  fetching,
  refetch,
  address,
}: {
  wallet: Holdings | undefined;
  pending: boolean;
  error: boolean;
  fetching: boolean;
  refetch: () => void;
  address: `0x${string}`;
}) {
  const currency = useCurrency();
  const [showAll, setShowAll] = useState(false);
  const rows = [...(wallet?.tokens ?? [])].sort((a, b) => Number(held(b)) - Number(held(a)) || (b.usd ?? 0) - (a.usd ?? 0));
  const heldRows = rows.filter(held);
  const visible = showAll ? rows : heldRows;
  return (
    <section className="space-y-3">
      <div className="flex items-end justify-between px-1">
        <div>
          <h2 className="font-display text-xl font-semibold tracking-[-0.03em]">Assets</h2>
          <p className="text-sm text-muted-foreground">
            {heldRows.length ? `${heldRows.length} of ${rows.length || 7} QIE tokens in this wallet.` : "Nothing in this wallet yet."}
          </p>
        </div>
        <button
          type="button"
          onClick={refetch}
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-muted-foreground hover:text-foreground"
        >
          <RefreshCw className={fetching ? "size-3.5 animate-spin" : "size-3.5"} /> Refresh
        </button>
      </div>
      {pending ? (
        <Skeleton className="h-80 rounded-[28px]" />
      ) : error ? (
        <FormError>Couldn’t read your balances. Try Refresh.</FormError>
      ) : (
        <div className="overflow-hidden rounded-[28px] border border-border bg-card">
          <div className="hidden grid-cols-[minmax(0,2.2fr)_minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1.1fr)_minmax(0,1.3fr)] gap-4 border-b border-border px-6 py-3 font-mono text-[11px] uppercase tracking-[0.08em] text-muted-foreground md:grid">
            <span>Token</span>
            <span className="text-right">Balance</span>
            <span className="text-right">Price</span>
            <span className="text-right">Value</span>
            <span className="text-right">Here</span>
          </div>
          {visible.length ? (
            <ul className="divide-y divide-border">
              {visible.map((t) => (
                <AssetRow key={t.symbol} holding={t} currency={currency} ngnPerUsd={wallet?.ngnPerUsd ?? null} address={address} />
              ))}
            </ul>
          ) : (
            <EmptyState
              framed={false}
              icon={WalletIcon}
              title="Nothing in this wallet yet"
              body="Send QIE to your address, bring it in from another chain, or withdraw it from an exchange. Or start with your free first bill."
              action={
                <Button asChild size="sm">
                  <a href={bridgeLink({ to: "QIE", recipient: address })} target="_blank" rel="noreferrer">
                    <ArrowUpRight className="size-4" /> From another chain
                  </a>
                </Button>
              }
            />
          )}
          {rows.length > heldRows.length ? (
            <button
              type="button"
              onClick={() => setShowAll((v) => !v)}
              className="flex w-full items-center justify-center gap-1.5 border-t border-border py-3 text-sm font-semibold text-muted-foreground transition-colors hover:bg-wash hover:text-foreground"
            >
              {showAll ? "Only what I hold" : `Show all ${rows.length} tokens on QIE`}
              <ChevronDown className={cn("size-4 transition-transform", showAll && "rotate-180")} />
            </button>
          ) : null}
        </div>
      )}
    </section>
  );
}

function AssetRow({
  holding,
  currency,
  ngnPerUsd,
  address,
}: {
  holding: Holding;
  currency: Currency;
  ngnPerUsd: number | null;
  address: `0x${string}`;
}) {
  const queryClient = useQueryClient();
  const tx = useTxFlow();
  const amount = holding.balance ? BigInt(holding.balance) : 0n;
  const has = amount > 0n;
  const use = USE_LABEL[holding.use];
  const unwrap = async () => {
    if (!holding.address) return;
    const hash = await tx.send({
      to: holding.address as `0x${string}`,
      data: encodeFunctionData({
        abi: WQIE_WITHDRAW,
        functionName: "withdraw",
        args: [amount],
      }),
    });
    if (hash) await queryClient.invalidateQueries({ queryKey: ["wallet"] });
  };
  const action =
    has && holding.use === "unwrap" ? (
      <Button size="sm" variant="outline" onClick={unwrap} loading={tx.step === "wallet" || tx.step === "confirming"}>
        Unwrap
      </Button>
    ) : has && holding.use === "swap" ? (
      <Button asChild size="sm" variant="outline">
        <a href={bridgeLink({ to: "QIE", recipient: address })} target="_blank" rel="noreferrer">
          Swap
        </a>
      </Button>
    ) : has && holding.use === "pays" ? (
      <Button asChild size="sm" variant="outline">
        <Link href="/app/pay">Pay</Link>
      </Button>
    ) : (
      <span className={cn("rounded-full px-2.5 py-1 text-xs font-semibold", use.tone)}>{use.text}</span>
    );

  return (
    <li
      className={cn(
        "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 px-4 py-3.5 sm:px-6 md:grid-cols-[minmax(0,2.2fr)_minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1.1fr)_minmax(0,1.3fr)]",
        !has && "text-muted-foreground",
      )}
    >
      <span className="flex min-w-0 items-center gap-3">
        <img
          src={holding.logo}
          alt=""
          width={36}
          height={36}
          className={cn("size-9 shrink-0 rounded-full bg-white object-contain ring-1 ring-border", !has && "opacity-60 grayscale")}
        />
        <span className="min-w-0">
          <span className={cn("block font-semibold", has && "text-foreground")}>{holding.symbol}</span>
          <span className="block truncate text-xs text-muted-foreground">{holding.name}</span>
        </span>
      </span>
      <span className="amount text-right md:order-none">
        <span className={cn("block font-semibold", has && "text-foreground")}>{has ? formatToken(amount, holding.decimals, 4) : "0"}</span>
        <span className="block text-xs text-muted-foreground md:hidden">{has ? formatMoney(currency, holding) : use.text}</span>
      </span>
      <span className="amount hidden text-right text-sm md:block">{holding.price == null
          ? "—"
          : currency === "NGN" && ngnPerUsd
            ? formatNaira(holding.price * ngnPerUsd, { kobo: holding.price * ngnPerUsd < 100 })
            : formatUsd(holding.price)}</span>
      <span className={cn("amount hidden text-right font-semibold md:block", has && "text-foreground")}>
        {has ? formatMoney(currency, holding) : "—"}
      </span>
      <span className="col-span-2 flex justify-end md:col-span-1">{action}</span>
      {tx.error ? <span className="sr-only">{tx.error}</span> : null}
    </li>
  );
}

function AddQie({ address }: { address: `0x${string}` }) {
  return (
    <section className="space-y-3">
      <div className="px-1">
        <h2 className="font-display text-xl font-semibold tracking-[-0.03em]">Add QIE</h2>
        <p className="text-sm text-muted-foreground">Besides your address above: from another chain, or from an exchange.</p>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <a
          href={bridgeLink({ to: "QIE", recipient: address })}
          target="_blank"
          rel="noreferrer"
          className="group flex flex-col rounded-[28px] bg-ink p-5 text-ink-foreground transition-transform hover:-translate-y-0.5"
        >
          <span className="flex -space-x-2">
            {CHAINS.map((c) => (
              <img
                key={c.name}
                src={c.logo}
                alt={c.name}
                title={c.name}
                width={36}
                height={36}
                className="size-9 rounded-full bg-white object-contain ring-2 ring-ink"
              />
            ))}
          </span>
          <h3 className="mt-4 font-semibold">From another chain</h3>
          <p className="mt-1 text-sm text-ink-foreground/65">
            USDC, USDT, ETH, BNB, SOL, TRX or TON from ten chains: Ethereum, Base, BNB Chain, Solana, Tron, TON and more. Todoku Bridge sends QIE to this wallet.
          </p>
          <span className="mt-auto inline-flex items-center gap-1.5 pt-5 text-sm font-semibold">
            Open Todoku Bridge <ArrowUpRight className="size-4 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
          </span>
        </a>

        <article id="exchanges" className="scroll-mt-24 rounded-[28px] border border-border bg-card p-2">
          <div className="px-3 pb-1 pt-3">
            <h3 className="font-semibold">From an exchange</h3>
            <p className="text-sm text-muted-foreground">Buy QIE, then withdraw it here on the QIE network (not BEP-20 or ERC-20).</p>
          </div>
          <ul>
            {EXCHANGES.map((x) => (
              <li key={x.name}>
                <a
                  href={x.url}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center gap-3 rounded-2xl px-3 py-2.5 transition-colors hover:bg-wash"
                >
                  <img src={x.logo} alt="" width={32} height={32} className="size-8 rounded-full bg-white object-contain ring-1 ring-border" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold">{x.name}</span>
                    <span className="block truncate text-xs text-muted-foreground">{x.note}</span>
                  </span>
                  <ArrowUpRight className="size-4 text-muted-foreground" />
                </a>
              </li>
            ))}
          </ul>
        </article>
      </div>
    </section>
  );
}
