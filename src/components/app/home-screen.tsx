"use client";

import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { ArrowDownLeft, ArrowUpRight, ChevronRight, Gift, Wallet, Zap } from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useConnection } from "@/hooks/use-connection";
import { formatMoney, useCurrency } from "@/hooks/use-currency";
import { bridgeLink } from "@/lib/bridge";
import { historyQuery } from "@/lib/query-keys";

import { useShell } from "./app-shell";
import { LoadError } from "./load-error";
import { OrderRow } from "./orders/order-row";
import { TrialCard } from "./trial-card";
import { trialQuery, walletQuery } from "./wallet-queries";

/**
 * Home (NEAR Business's Home): the one next step as a banner, your balances, your recent bills, and what's still on
 * its way. Paying lives on its own page ("Pay a bill"); Home never repeats it.
 */
export function HomeScreen() {
  const { address } = useConnection();
  return (
    <div data-wide className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] lg:items-start lg:gap-8">
      <h1 className="sr-only">Home</h1>
      <div className="space-y-6">
        <NextStep address={address} />
        <Balances address={address} />
        <RecentBills address={address} />
      </div>
      <InProgress address={address} />
    </div>
  );
}

/** The banner: your free first bill, else "add QIE", else "pay your next bill". */
function NextStep({ address }: { address: string | undefined }) {
  const trial = useQuery(trialQuery());
  const wallet = useQuery({ ...walletQuery(address), enabled: Boolean(address) });
  const { openReceive } = useShell();
  if (trial.data?.open && !trial.data.used) return <TrialCard />;
  const hasQie = (wallet.data?.tokens ?? []).some((t) => t.use === "pays" && t.balance !== null && BigInt(t.balance) > 0n);
  if (wallet.data && !hasQie) {
    return (
      <Banner
        title="Add QIE to pay your bills"
        body="Receive it from a friend, bring it from another chain, or withdraw it from an exchange."
        actions={
          <>
            <Button variant="secondary" onClick={openReceive}>
              <ArrowDownLeft className="size-4" /> Receive
            </Button>
            <Button asChild variant="ghost" className="text-ink-foreground hover:bg-white/10 hover:text-ink-foreground">
              <a href={bridgeLink({ to: "QIE", recipient: address })} target="_blank" rel="noreferrer">
                From another chain <ArrowUpRight className="size-4" />
              </a>
            </Button>
          </>
        }
      />
    );
  }
  return (
    <Banner
      title="Pay your next bill"
      body="Airtime, data, power, TV and exam PINs. Delivered, or your money comes back."
      actions={
        <Button asChild variant="secondary">
          <Link href="/app/pay">
            <Zap className="size-4" /> Pay a bill
          </Link>
        </Button>
      }
    />
  );
}

function Banner({ title, body, actions }: { title: string; body: string; actions: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-4 rounded-[28px] bg-ink p-6 text-ink-foreground sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <p className="font-display text-xl font-semibold tracking-[-0.03em]">{title}</p>
        <p className="mt-1 text-sm text-ink-foreground/65">{body}</p>
      </div>
      <div className="flex shrink-0 flex-wrap gap-2">{actions}</div>
    </section>
  );
}

/** Balances (NEAR's card): your wallet on QIE and your QIE back, each one row into its place. */
function Balances({ address }: { address: string | undefined }) {
  const wallet = useQuery({ ...walletQuery(address), enabled: Boolean(address) });
  const currency = useCurrency();
  const held = (wallet.data?.tokens ?? []).filter((t) => t.balance !== null && BigInt(t.balance) > 0n);
  return (
    <section className="rounded-[28px] border border-border bg-card p-2">
      <p className="px-4 pb-1 pt-3 text-sm font-medium text-muted-foreground">Balances</p>
      <ul className="divide-y divide-border">
        <Row
          href="/app/wallet"
          icon={<Wallet className="size-4" />}
          title="Wallet"
          sub={wallet.isPending ? "…" : `${held.length} ${held.length === 1 ? "token" : "tokens"} on QIE`}
          value={wallet.data ? formatMoney(currency, { ngn: wallet.data.totalNgn, usd: wallet.data.totalUsd }) : wallet.isPending ? null : "—"}
        />
        <Row href="/app/rewards" icon={<Gift className="size-4" />} title="QIE back" sub="On every bill that arrives" value="See rewards" />
      </ul>
    </section>
  );
}

function Row({ href, icon, title, sub, value }: { href: string; icon: React.ReactNode; title: string; sub: string; value: string | null }) {
  return (
    <li>
      <Link href={href} className="group flex items-center gap-3 rounded-2xl px-4 py-3.5 transition-colors hover:bg-wash">
        <span className="grid size-9 place-items-center rounded-full bg-wash">{icon}</span>
        <span className="min-w-0 flex-1">
          <span className="block font-semibold">{title}</span>
          <span className="block text-sm text-muted-foreground">{sub}</span>
        </span>
        {value === null ? <Skeleton className="h-5 w-20" /> : <span className="amount font-semibold">{value}</span>}
        <ChevronRight className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
      </Link>
    </li>
  );
}

/** Recent bills (NEAR's Recent transactions): the last five, each opening its receipt. */
function RecentBills({ address }: { address: string | undefined }) {
  const history = useInfiniteQuery(historyQuery(address, "all"));
  const items = history.data?.pages[0]?.items.slice(0, 5) ?? [];
  return (
    <section className="space-y-2">
      <div className="flex items-end justify-between px-1">
        <div>
          <h2 className="font-display text-xl font-semibold tracking-[-0.03em]">Recent bills</h2>
          <p className="text-sm text-muted-foreground">Each opens its receipt.</p>
        </div>
        {items.length ? (
          <Link href="/app/orders" className="text-sm font-semibold text-muted-foreground hover:text-foreground">
            See all
          </Link>
        ) : null}
      </div>
      {history.isError ? (
        <LoadError onRetry={() => history.refetch()} retrying={history.isFetching}>
          Your bills didn’t load.
        </LoadError>
      ) : history.isPending ? (
        <Skeleton className="h-40 rounded-[28px]" />
      ) : items.length === 0 ? (
        <EmptyState title="No bills yet" body="Your bills will show up here." />
      ) : (
        <ul className="rounded-[28px] border border-border bg-card p-2">
          {items.map((item) => (
            <li key={item.id}>
              <OrderRow item={item} when="date" />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** In progress (NEAR's Pending requests): bills paid and still on their way. */
function InProgress({ address }: { address: string | undefined }) {
  const history = useInfiniteQuery(historyQuery(address, "active"));
  const items = history.data?.pages[0]?.items.slice(0, 5) ?? [];
  return (
    <section className="space-y-2 lg:sticky lg:top-8">
      <h2 className="px-1 font-display text-xl font-semibold tracking-[-0.03em]">In progress</h2>
      {history.isPending ? (
        <Skeleton className="h-32 rounded-[28px]" />
      ) : items.length === 0 ? (
        <EmptyState title="Nothing on its way" body="Bills being delivered show up here." />
      ) : (
        <ul className="rounded-[28px] border border-border bg-card p-2">
          {items.map((item) => (
            <li key={item.id}>
              <OrderRow item={item} when="date" />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** NEAR's empty state: ghost rows behind one line, so an empty list still looks like the list it will be. */
function EmptyState({ title, body }: { title: string; body: string }) {
  return (
    <div className="relative overflow-hidden rounded-[28px] border border-border bg-card p-4">
      <div aria-hidden className="space-y-3 opacity-50">
        {[0, 1, 2].map((i) => (
          <div key={i} className="flex items-center gap-3">
            <span className="size-9 rounded-full bg-wash" />
            <span className="flex-1 space-y-1.5">
              <span className="block h-3 w-1/2 rounded-full bg-wash" />
              <span className="block h-2.5 w-1/3 rounded-full bg-wash" />
            </span>
            <span className="h-3 w-14 rounded-full bg-wash" />
          </div>
        ))}
      </div>
      <div className="absolute inset-0 grid place-items-center bg-card/40 text-center">
        <div>
          <p className="font-semibold">{title}</p>
          <p className="text-sm text-muted-foreground">{body}</p>
        </div>
      </div>
    </div>
  );
}
