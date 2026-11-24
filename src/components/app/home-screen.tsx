"use client";

import { useInfiniteQuery } from "@tanstack/react-query";
import { ArrowUpRight, Gift, HandCoins, ShieldCheck } from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { HISTORY, REWARDS } from "@/config/constants";
import { useConnection } from "@/hooks/use-connection";
import { useReclaimDelay } from "@/hooks/use-reclaim-delay";
import { useWalletSession } from "@/hooks/use-wallet-session";
import { qieSymbol } from "@/lib/network";
import { historyQuery } from "@/lib/query-keys";

import { BalanceCard } from "./balances";
import { useConnectSheet } from "./connect-sheet";
import { ListSkeleton } from "./orders/orders-screen";
import { OrderRow } from "./orders/order-row";
import { SavedRow } from "./saved-recipients";
import { ServiceGrid } from "./service-grid";
import { SignInCard } from "./sign-in-card";
import { TryCard } from "./try-screen";
import { LoadError } from "./load-error";

export function HomeScreen() {
  const { status } = useConnection();
  const connected = status === "connected";
  const pending = status === "reconnecting" || status === "connecting";

  return (
    <div data-wide className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] lg:items-start lg:gap-8">
      <div className="space-y-6">
        {/* Signed out, the welcome card carries the page's heading; signed in, the balance does the talking. */}
        {connected ? <h1 className="sr-only">Home</h1> : null}
        {pending ? <Skeleton className="h-60 w-full rounded-[32px]" /> : connected ? <BalanceCard /> : <Welcome />}
        <ServiceGrid />
      </div>
      <div className="space-y-4 lg:sticky lg:top-24">
        {connected ? <YourActivity /> : null}
        <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
          <RewardsCard />
          <SellCard />
        </div>
        <DropCard />
        <AskCard />
        <TryCard />
        <PromiseNote />
      </div>
    </div>
  );
}

/** Before a wallet is connected: what this is, in the landing's words, and the one thing to do. */
function Welcome() {
  const { open } = useConnectSheet();
  return (
    <section className="rounded-[32px] border border-border bg-card px-5 pb-5 pt-6 sm:px-7 sm:pt-8">
      <p className="inline-flex items-center gap-2 rounded-full border border-border bg-background px-2.5 py-1 text-xs font-medium">
        <span className="size-1.5 rounded-full bg-live" /> Arrives, or comes back.
      </p>
      <h1 className="mt-5 font-display text-[2.5rem] font-semibold leading-[0.95] tracking-[-0.045em] sm:text-[3.25rem]">
        Pay any bill with {qieSymbol}.
        <span className="block text-second">Delivered, or refunded.</span>
      </h1>
      <p className="mt-4 max-w-md text-[15px] text-muted-foreground">
        Airtime, data, power, TV and exam PINs in Nigeria. Your payment waits in an escrow on QIE until the bill lands.
      </p>
      <div className="mt-6 flex flex-wrap items-center gap-3">
        <Button size="lg" onClick={open}>
          Connect wallet
        </Button>
        <Link href="/#how" className="text-sm font-semibold text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">
          How it works
        </Link>
      </div>
      <dl className="mt-7 grid grid-cols-3 gap-3 border-t border-border pt-4">
        {[
          ["Sign-up", "None"],
          ["Our fee", "₦0"],
          ["If it fails", "Refunded"],
        ].map(([k, v]) => (
          <div key={k}>
            <dt className="font-mono text-[10px] uppercase tracking-[0.08em] text-muted-foreground">{k}</dt>
            <dd className="mt-1 font-display text-lg font-semibold tracking-[-0.02em]">{v}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** Saved numbers and the last few orders: private to the wallet, so they appear once it has signed in. */
function YourActivity() {
  const { address } = useConnection();
  const session = useWalletSession();
  if (session.loading) return null;
  if (!session.signedIn) {
    return <SignInCard compact title="Your orders and saved numbers" body="Sign in once to see them here. No fee." />;
  }
  return (
    <div className="space-y-4">
      <SavedRow />
      <RecentOrders wallet={address} />
    </div>
  );
}

function RecentOrders({ wallet }: { wallet: string | undefined }) {
  const history = useInfiniteQuery(historyQuery(wallet, "all"));
  const items = history.data?.pages[0]?.items.slice(0, HISTORY.homeRecent) ?? [];
  if (history.isError) {
    return (
      <LoadError onRetry={() => history.refetch()} retrying={history.isFetching}>
        Your recent orders didn’t load.
      </LoadError>
    );
  }
  if (!history.isPending && items.length === 0) return null;
  return (
    <section aria-label="Recent orders" className="rounded-[28px] border border-border bg-card p-2">
      <div className="flex items-center justify-between px-3 pb-1 pt-2">
        <h2 className="font-mono text-[11px] uppercase tracking-[0.08em] text-muted-foreground">Recent</h2>
        <Link href="/app/orders" className="-my-2 flex min-h-11 items-center px-1 text-sm font-semibold text-muted-foreground hover:text-foreground">
          See all →
        </Link>
      </div>
      {history.isPending ? (
        <ListSkeleton rows={2} />
      ) : (
        <ul>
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

/** The promise, said once, plainly, where people decide to pay. */
function PromiseNote() {
  const reclaim = useReclaimDelay();
  return (
    <section className="flex gap-3 rounded-[24px] border border-dashed border-border p-4">
      <ShieldCheck className="mt-0.5 size-5 shrink-0 text-success-ink" />
      <p className="text-sm text-muted-foreground">
        <span className="font-semibold text-foreground">Delivered, or your money back.</span> Your payment waits in an
        escrow on QIE and only goes to us once the bill has arrived. If it fails, it comes back on its own; after{" "}
        {reclaim.label} you can always take it back yourself.{" "}
        <Link href="/#how" className="font-semibold text-foreground underline-offset-4 hover:underline">
          How it works
        </Link>
      </p>
    </section>
  );
}

/** Home → Rewards (C12, C21): what every bill earns, and inviting. */
function RewardsCard() {
  return (
    <Link
      href="/app/rewards"
      className="group flex min-h-40 flex-col justify-between rounded-[26px] bg-mint p-4 transition-transform hover:-translate-y-0.5"
    >
      <span className="flex items-center justify-between font-mono text-[11px] uppercase tracking-[0.08em] text-foreground/60">
        QIE back <ArrowUpRight className="size-4 opacity-50 transition-opacity group-hover:opacity-100" />
      </span>
      <span>
        <span className="block font-display text-[1.9rem] font-semibold leading-none tracking-[-0.045em]">
          Up to {REWARDS.tierMultiplier.verified}×
        </span>
        <span className="mt-1.5 block text-sm leading-snug text-foreground/70">on every bill that arrives</span>
      </span>
    </Link>
  );
}

/** Home → Drops (C13): airtime or data for a whole group, claimed with a signature. */
function DropCard() {
  return (
    <Link
      href="/app/drops"
      className="group flex items-center gap-3 rounded-[24px] bg-blush px-4 py-3.5 transition-transform hover:-translate-y-0.5"
    >
      <span className="grid size-10 shrink-0 place-items-center rounded-full bg-background">
        <Gift className="size-5 text-live" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold">Gift airtime to a group</span>
        <span className="block truncate text-sm text-foreground/65">Fund it once; everyone claims with their own number</span>
      </span>
      <ArrowUpRight className="size-4 shrink-0 opacity-50 transition-opacity group-hover:opacity-100" />
    </Link>
  );
}

/** Home → Ask someone to pay (C16): a link for one bill, paid by anyone with QIE. */
function AskCard() {
  return (
    <Link
      href="/app/ask"
      className="group flex items-center gap-3 rounded-[24px] bg-sky px-4 py-3.5 transition-transform hover:-translate-y-0.5"
    >
      <span className="grid size-10 shrink-0 place-items-center rounded-full bg-background">
        <HandCoins className="size-5 text-refund" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold">Ask someone to pay</span>
        <span className="block truncate text-sm text-foreground/65">Send a link for a bill; they pay with QIE</span>
      </span>
      <ArrowUpRight className="size-4 shrink-0 opacity-50 transition-opacity group-hover:opacity-100" />
    </Link>
  );
}

/** Home → Sell for others (C10): shops and agents sell bills to customers who pay cash, at the agent price. */
function SellCard() {
  return (
    <Link
      href="/app/agent"
      className="group flex min-h-40 flex-col justify-between rounded-[26px] bg-primary p-4 text-primary-foreground transition-transform hover:-translate-y-0.5"
    >
      <span className="flex items-center justify-between font-mono text-[11px] uppercase tracking-[0.08em] opacity-65">
        For shops <ArrowUpRight className="size-4 opacity-60 transition-opacity group-hover:opacity-100" />
      </span>
      <span>
        <span className="block font-display text-[1.45rem] font-semibold leading-[1.05] tracking-[-0.035em]">
          Sell for others
        </span>
        <span className="mt-1.5 block text-sm leading-snug opacity-70">Keep part of every sale</span>
      </span>
    </Link>
  );
}
