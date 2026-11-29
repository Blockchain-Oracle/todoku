"use client";

import { useInfiniteQuery } from "@tanstack/react-query";
import { Bell, ChevronDown, Download, Loader2, ReceiptText, RotateCw } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef } from "react";

import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { useConnection } from "@/hooks/use-connection";
import { useNow } from "@/hooks/use-now";
import { useWalletSession } from "@/hooks/use-wallet-session";
import { formatNaira } from "@/lib/format";
import { SignedOutError, historyQuery } from "@/lib/query-keys";
import { cn } from "@/lib/utils";
import { radioKeys } from "@/lib/radio-keys";
import type { HistoryFilter } from "@/server/orders/history";

import { useConnectSheet } from "../connect-sheet";
import { SignInCard } from "../sign-in-card";
import { OrderRow, groupByDay } from "./order-row";

/**
 * Order history (C7): every order the wallet paid for, grouped by day, with status chips, a service filter and a
 * CSV download. Private to the signed-in wallet.
 */

const FILTERS: { value: HistoryFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "active", label: "In progress" },
  { value: "delivered", label: "Delivered" },
  { value: "refunded", label: "Refunded" },
];

const KINDS = [
  { value: "", label: "All services" },
  { value: "airtime", label: "Airtime" },
  { value: "data", label: "Data" },
  { value: "electricity", label: "Electricity" },
  { value: "tv", label: "TV" },
  { value: "exam", label: "Exam PINs" },
] as const;

const ACTIVE = new Set(["awaiting_payment", "held", "delivering", "delivered", "failed", "reversed"]);

export function OrdersScreen() {
  const { address, status } = useConnection();
  const { open } = useConnectSheet();
  const session = useWalletSession();

  return (
    <div data-wide className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)] lg:items-start lg:gap-10">
      <div className="min-w-0 space-y-5">
        <header className="flex items-center justify-between gap-3 pt-2">
          <div>
            <h1 className="font-display text-[2.1rem] font-semibold leading-none tracking-[-0.045em]">Activity</h1>
            <p className="mt-1 text-muted-foreground">Every bill you paid, each with its receipt.</p>
          </div>
          {session.signedIn ? (
            <Button asChild variant="outline" size="sm" className="lg:hidden">
              <a href="/api/orders/export" download>
                <Download className="size-3.5" /> CSV
              </a>
            </Button>
          ) : null}
        </header>

        {status !== "connected" || !address ? (
          <section className="rounded-3xl bg-wash p-5">
            <p className="font-semibold">Sign in to see your orders</p>
            <Button className="mt-4" onClick={open}>
              Sign in
            </Button>
          </section>
        ) : session.loading ? (
          <ListSkeleton />
        ) : !session.signedIn ? (
          <SignInCard title="Sign in to see your orders" body="Your orders, tokens and saved numbers stay private to your wallet." />
        ) : (
          // The service filter can come from the link ("Find a token" opens electricity); read in the browser only.
          <Suspense fallback={<ListSkeleton />}>
            <History wallet={address} />
          </Suspense>
        )}
      </div>
      {session.signedIn && address ? <ActivitySide wallet={address} /> : null}
    </div>
  );
}

/**
 * Beside the list: what your bills add up to (from the latest page, the same one Home reads), the CSV, and where
 * tokens, PINs and help live. Each number opens the list filtered to it.
 */
function ActivitySide({ wallet }: { wallet: string }) {
  const history = useInfiniteQuery(historyQuery(wallet, "all"));
  const items = history.data?.pages.flatMap((p) => p.items) ?? [];
  const delivered = items.filter((i) => i.status === "delivered" || i.status === "released");
  const refunded = items.filter((i) => i.status === "refunded" || i.status === "reclaimed");
  const moving = items.filter((i) => i.status === "awaiting_payment" || i.status === "held" || i.status === "delivering");
  const spent = delivered.reduce((s, i) => s + i.amountLocal, 0);
  const stats = [
    { label: "Delivered", value: String(delivered.length), href: "/app/orders?status=delivered" },
    { label: "On its way", value: String(moving.length), href: "/app/orders?status=active" },
    { label: "Refunded", value: String(refunded.length), href: "/app/orders?status=refunded" },
    { label: "Paid for", value: formatNaira(spent), href: null },
  ];
  return (
    <aside className="hidden space-y-4 lg:sticky lg:top-8 lg:block">
      <section className="rounded-[28px] bg-ink p-5 text-ink-foreground">
        <h2 className="font-semibold">So far</h2>
        {history.isPending ? (
          <Skeleton className="mt-4 h-28 rounded-2xl bg-white/10" />
        ) : (
          <dl className="mt-4 grid grid-cols-2 gap-2">
            {stats.map((s) => {
              const body = (
                <>
                  <dt className="text-xs text-ink-foreground/60">{s.label}</dt>
                  <dd className="amount mt-1 text-xl font-semibold">{s.value}</dd>
                </>
              );
              return s.href ? (
                <Link key={s.label} href={s.href} className="rounded-2xl bg-white/[0.07] p-3.5 transition-colors hover:bg-white/[0.12]">
                  {body}
                </Link>
              ) : (
                <div key={s.label} className="rounded-2xl bg-white/[0.07] p-3.5">
                  {body}
                </div>
              );
            })}
          </dl>
        )}
      </section>
      <ul className="overflow-hidden rounded-[28px] border border-border bg-card">
        {[
          { href: "/api/orders/export", icon: Download, title: "Download CSV", body: "Every bill, for your records or your books.", download: true },
          {
            href: "/app/orders?kind=electricity",
            icon: ReceiptText,
            title: "Find a token or PIN",
            body: "Electricity tokens and exam PINs are on each receipt.",
          },
          { href: "/app/account?tab=notifications", icon: Bell, title: "Receipts on Telegram", body: "Delivered, refunded and reminders, in a chat." },
        ].map(({ href, icon: Icon, title, body, download }) => (
          <li key={title} className="border-b border-border last:border-b-0">
            <a href={href} download={download || undefined} className="flex items-center gap-3 px-4 py-3.5 transition-colors hover:bg-wash">
              <span className="grid size-9 shrink-0 place-items-center rounded-full bg-wash">
                <Icon className="size-4" />
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-semibold">{title}</span>
                <span className="block text-xs text-muted-foreground">{body}</span>
              </span>
            </a>
          </li>
        ))}
      </ul>
    </aside>
  );
}

function History({ wallet }: { wallet: string }) {
  // Both filters live in the URL (?status=…&kind=…): a refresh, Back or a shared link keeps them.
  const params = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const wantedStatus = params.get("status") ?? "all";
  const filter = (FILTERS.some((f) => f.value === wantedStatus) ? wantedStatus : "all") as HistoryFilter;
  const wantedKind = params.get("kind") ?? "";
  const kind = KINDS.some((k) => k.value === wantedKind) ? wantedKind : "";
  const setParam = (key: "status" | "kind", value: string, fallback: string) => {
    const q = new URLSearchParams(params.toString());
    if (value === fallback) q.delete(key);
    else q.set(key, value);
    const query = q.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  };
  const setFilter = (value: HistoryFilter) => setParam("status", value, "all");
  const setKind = (value: string) => setParam("kind", value, "");
  const now = useNow(60_000);
  const history = useInfiniteQuery({
    ...historyQuery(wallet, filter, kind || undefined),
    // Orders still moving refresh on their own while the list is open.
    refetchInterval: (query) => (query.state.data?.pages.some((p) => p.items.some((i) => ACTIVE.has(i.status))) ? 5_000 : false),
  });
  const items = history.data?.pages.flatMap((p) => p.items) ?? [];
  // `now` is 0 only during hydration, before any rows exist (history loads in the browser).
  const groups = groupByDay(items, now);
  const kindLabel = KINDS.find((k) => k.value === kind)?.label ?? "All services";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div role="radiogroup" onKeyDown={radioKeys} aria-label="Status" className="flex flex-wrap gap-1.5">
          {FILTERS.map((f) => (
            <button
              key={f.value}
              type="button"
              role="radio"
              aria-checked={filter === f.value}
              tabIndex={filter === f.value ? 0 : -1}
              onClick={() => setFilter(f.value)}
              className={cn(
                "min-h-11 rounded-full px-4 text-sm font-semibold transition-colors sm:min-h-9 sm:pointer-coarse:min-h-11",
                filter === f.value ? "bg-foreground text-background" : "bg-muted text-muted-foreground hover:text-foreground",
              )}
            >
              {f.label}
            </button>
          ))}
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              className="ml-auto inline-flex min-h-11 items-center gap-1 rounded-full border border-border px-4 text-sm font-semibold sm:min-h-9 sm:pointer-coarse:min-h-11"
            >
              {kindLabel} <ChevronDown className="size-3.5" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuRadioGroup value={kind} onValueChange={setKind}>
              {KINDS.map((k) => (
                <DropdownMenuRadioItem key={k.value} value={k.value}>
                  {k.label}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {history.isPending ? (
        <ListSkeleton />
      ) : history.isError ? (
        history.error instanceof SignedOutError ? (
          <SignInCard title="Sign in again" body="Your sign-in ran out. One signature brings your orders back." />
        ) : (
          <div className="rounded-[28px] border border-border bg-card p-5 text-center">
            <p className="font-semibold">Couldn’t load your orders</p>
            <Button variant="outline" size="sm" className="mt-3" onClick={() => history.refetch()}>
              <RotateCw className="size-3.5" /> Try again
            </Button>
          </div>
        )
      ) : items.length === 0 ? (
        <Empty filtered={filter !== "all" || kind !== ""} onReset={() => (setFilter("all"), setKind(""))} />
      ) : (
        <>
          {groups.map((group) => (
            <section key={group.key} aria-label={group.label}>
              <div className="flex items-baseline justify-between border-b border-border px-2 pb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                <span>{group.label}</span>
                {group.spent > 0 ? <span className="amount normal-case tracking-normal">{formatNaira(group.spent)}</span> : null}
              </div>
              <ul className="mt-1">
                {group.items.map((item) => (
                  <li key={item.id}>
                    <OrderRow item={item} />
                  </li>
                ))}
              </ul>
            </section>
          ))}
          <LoadMore hasMore={Boolean(history.hasNextPage)} loading={history.isFetchingNextPage} onMore={() => history.fetchNextPage()} />
        </>
      )}
    </div>
  );
}

/** Loads the next page when the end of the list scrolls into view, with a button as the fallback. */
function LoadMore({ hasMore, loading, onMore }: { hasMore: boolean; loading: boolean; onMore: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = ref.current;
    if (!node || !hasMore) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting) && !loading) onMore();
      },
      { rootMargin: "200px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasMore, loading, onMore]);

  if (!hasMore) return <p className="py-4 text-center text-xs text-muted-foreground">That’s everything.</p>;
  return (
    <div ref={ref} className="flex justify-center py-3">
      <Button variant="ghost" size="sm" onClick={onMore} disabled={loading}>
        {loading ? <Loader2 className="size-4 animate-spin" /> : null}
        {loading ? "Loading…" : "Show more"}
      </Button>
    </div>
  );
}

function Empty({ filtered, onReset }: { filtered: boolean; onReset: () => void }) {
  return (
    <section className="flex flex-col items-center gap-2 rounded-3xl bg-wash px-6 py-10 text-center">
      <span className="grid size-12 place-items-center rounded-full bg-background">
        <ReceiptText className="size-6 text-muted-foreground" />
      </span>
      <p className="mt-1 font-semibold">{filtered ? "Nothing here" : "No orders yet"}</p>
      <p className="max-w-xs text-sm text-muted-foreground">
        {filtered ? "No orders match these filters." : "Your airtime, data and bills will show here, with their receipts."}
      </p>
      {filtered ? (
        <Button variant="outline" size="sm" className="mt-2" onClick={onReset}>
          Show all
        </Button>
      ) : (
        <Button asChild size="sm" className="mt-2">
          <Link href="/app/pay/airtime">Buy airtime</Link>
        </Button>
      )}
    </section>
  );
}

export function ListSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="space-y-2" aria-hidden>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-3 px-2 py-2.5">
          <Skeleton className="size-11 rounded-full" />
          <div className="flex-1 space-y-1.5">
            <Skeleton className="h-4 w-1/2" />
            <Skeleton className="h-3.5 w-1/3" />
          </div>
          <Skeleton className="h-5 w-16" />
        </div>
      ))}
    </div>
  );
}
