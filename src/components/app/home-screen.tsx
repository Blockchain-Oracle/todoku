"use client";

import { useInfiniteQuery } from "@tanstack/react-query";
import { ShieldCheck } from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { HISTORY } from "@/config/constants";
import { useConnection } from "@/hooks/use-connection";
import { useReclaimDelay } from "@/hooks/use-reclaim-delay";
import { useWalletSession } from "@/hooks/use-wallet-session";
import { historyQuery } from "@/lib/query-keys";

import { BalanceCard } from "./balances";
import { useConnectSheet } from "./connect-sheet";
import { ListSkeleton } from "./orders/orders-screen";
import { OrderRow } from "./orders/order-row";
import { SavedRow } from "./saved-recipients";
import { ServiceGrid } from "./service-grid";
import { SignInCard } from "./sign-in-card";
import { TrialCard } from "./trial-card";
import { LoadError } from "./load-error";

export function HomeScreen() {
  const { status } = useConnection();
  const connected = status === "connected";
  const pending = status === "reconnecting" || status === "connecting";

  // S2: one place that answers "what needs me, and what can I pay?" — no landing pitch, no promo cards (each of
  // those has its own place in the sidebar now).
  return (
    <div data-wide className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] lg:items-start lg:gap-8">
      <div className="space-y-6">
        <h1 className="sr-only">Home</h1>
        <TrialCard compact />
        {pending ? <Skeleton className="h-60 w-full rounded-[32px]" /> : connected ? <BalanceCard /> : null}
        <ServiceGrid />
      </div>
      <div className="space-y-4 lg:sticky lg:top-6">
        {connected ? <YourActivity /> : <SignedOutNote />}
        <PromiseNote />
      </div>
    </div>
  );
}

/** Signed out: nothing is locked; say so once, with the one way in. */
function SignedOutNote() {
  const { open } = useConnectSheet();
  return (
    <section className="space-y-3 rounded-[28px] border border-border bg-card p-5">
      <p className="font-semibold">Pick a bill and see its price. Nothing to set up.</p>
      <p className="text-sm text-muted-foreground">You sign in when you pay: a passkey, or the wallet you already use.</p>
      <Button variant="outline" onClick={() => open()}>
        Sign in
      </Button>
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




