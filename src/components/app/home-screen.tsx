"use client";

import { useInfiniteQuery } from "@tanstack/react-query";
import { ArrowRight, ChevronRight, Gift, ShieldCheck, Store } from "lucide-react";
import Link from "next/link";
import { useConnection } from "wagmi";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { HISTORY } from "@/config/constants";
import { useReclaimDelay } from "@/hooks/use-reclaim-delay";
import { useWalletSession } from "@/hooks/use-wallet-session";
import { isTestnet, qieSymbol } from "@/lib/network";
import { historyQuery } from "@/lib/query-keys";

import { BalanceCard, LOW_QIE, useBalances } from "./balances";
import { useConnectSheet } from "./connect-sheet";
import { ListSkeleton } from "./orders/orders-screen";
import { OrderRow } from "./orders/order-row";
import { SavedRow } from "./saved-recipients";
import { ServiceGrid } from "./service-grid";
import { SignInCard } from "./sign-in-card";
import { TryCard } from "./try-screen";

export function HomeScreen() {
  const { status } = useConnection();

  if (status === "reconnecting" || status === "connecting") {
    return (
      <div className="space-y-6">
        <Skeleton className="h-52 w-full rounded-[28px]" />
        <ServiceGrid />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {status === "connected" ? <ConnectedTop /> : <Welcome />}
      <ServiceGrid />
      {status === "connected" ? <YourActivity /> : null}
      <RewardsCard />
      <SellCard />
      <TryCard />
      <PromiseNote />
    </div>
  );
}

function Welcome() {
  const { open } = useConnectSheet();
  return (
    <section className="rounded-[28px] bg-wash px-5 py-7">
      <h1 className="font-display text-[2.5rem] font-extrabold leading-[0.95] tracking-tight">
        Bills, paid
        <br />
        in QIE.
      </h1>
      <p className="mt-3 max-w-sm text-[15px] text-muted-foreground">
        Airtime, data, electricity and TV in Nigeria. If it doesn&apos;t arrive, your money comes back on its own.
      </p>
      <Button size="lg" className="mt-5" onClick={open}>
        Connect wallet
      </Button>
    </section>
  );
}

function ConnectedTop() {
  const b = useBalances();
  const low = !b.isLoading && b.qieAmount < LOW_QIE;
  return (
    <div className="space-y-3">
      <BalanceCard />
      {low ? (
        <Link
          href="/app/get-qie"
          className="flex items-center gap-3 rounded-3xl border border-border bg-card px-4 py-3 transition-colors hover:bg-muted"
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- local logo */}
          <img src="/logos/qie-mark.png" alt="" className="size-9 rounded-full bg-muted p-1" />
          <span className="flex-1">
            <span className="block font-semibold">Get {qieSymbol}</span>
            <span className="block text-sm text-muted-foreground">
              {isTestnet ? "Free test coins to try it out" : "You need a little QIE to pay"}
            </span>
          </span>
          <ArrowRight className="size-4 text-muted-foreground" />
        </Link>
      ) : null}
    </div>
  );
}

/** Saved numbers and the last few orders: private to the wallet, so they appear once it has signed in. */
function YourActivity() {
  const { address } = useConnection();
  const session = useWalletSession();
  if (session.loading) return null;
  if (!session.signedIn) {
    return (
      <SignInCard
        compact
        title="Your orders and saved numbers"
        body="Sign in once to see them here. No fee."
      />
    );
  }
  return (
    <div className="space-y-5">
      <SavedRow />
      <RecentOrders wallet={address} />
    </div>
  );
}

function RecentOrders({ wallet }: { wallet: string | undefined }) {
  const history = useInfiniteQuery(historyQuery(wallet, "all"));
  const items = history.data?.pages[0]?.items.slice(0, HISTORY.homeRecent) ?? [];
  if (!history.isPending && items.length === 0) return null;
  return (
    <section aria-label="Recent orders" className="space-y-1">
      <div className="flex items-center justify-between px-1">
        <h2 className="text-sm font-semibold text-muted-foreground">Recent</h2>
        <Link href="/app/orders" className="text-sm font-semibold text-muted-foreground hover:text-foreground">
          See all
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
    <section className="flex gap-3 rounded-3xl border border-border p-4">
      <ShieldCheck className="mt-0.5 size-5 shrink-0 text-success-ink" />
      <p className="text-sm text-muted-foreground">
        <span className="font-semibold text-foreground">Delivered, or your money back.</span> Your payment waits in an
        escrow contract on QIE. It goes to us only once the airtime, data, token or subscription has arrived. If it
        fails, it comes back to you automatically, and you can always take it back yourself after {reclaim.label}.
      </p>
    </section>
  );
}

/** Home → Rewards (C12, C21): what every bill earns, and inviting. */
function RewardsCard() {
  return (
    <Link
      href="/app/rewards"
      className="group flex items-center gap-3 rounded-3xl border border-border p-4 transition-colors hover:bg-muted"
    >
      <span className="grid size-11 shrink-0 place-items-center rounded-full bg-lime text-forest">
        <Gift className="size-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold">QIE back on every bill</span>
        <span className="block text-sm text-muted-foreground">Up to 2× with a verified QIE ID. Invite friends to earn more.</span>
      </span>
      <ChevronRight className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
    </Link>
  );
}


/** Home → Sell for others (C10): shops and agents sell bills to customers who pay cash, at the agent price. */
function SellCard() {
  return (
    <Link
      href="/app/agent"
      className="group flex items-center gap-3 rounded-3xl border border-border p-4 transition-colors hover:bg-muted"
    >
      <span className="grid size-11 shrink-0 place-items-center rounded-full bg-ink text-ink-foreground">
        <Store className="size-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold">Sell for others</span>
        <span className="block text-sm text-muted-foreground">Run a shop? Sell bills at the agent price and print receipts.</span>
      </span>
      <ChevronRight className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
    </Link>
  );
}
