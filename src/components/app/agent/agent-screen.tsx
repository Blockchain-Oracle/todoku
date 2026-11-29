"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ArrowUpRight, BadgeCheck, Check, Copy, Download, Gem, Layers, Plus, Settings2, Share2, Store, X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { FormError } from "@/components/ui/form-error";
import { QIE_APIS } from "@/config/chain";
import { AGENT } from "@/config/constants";
import { clientEnv } from "@/config/env";
import { SERVICES } from "@/config/services";
import { useConnection } from "@/hooks/use-connection";
import { useCopy } from "@/hooks/use-copy";
import { useWalletSession } from "@/hooks/use-wallet-session";
import { formatNaira } from "@/lib/format";
import { type AgentResponse, SignedOutError, agentDashboardQuery, agentQuery } from "@/lib/query-keys";
import { cn } from "@/lib/utils";
import type { AgentDashboard, AgentProfile } from "@/server/agents";

import { useBalances } from "../balances";
import { useConnectSheet } from "../connect-sheet";
import { ListSkeleton } from "../orders/orders-screen";
import { ResponsiveSheet } from "../responsive-sheet";
import { ServiceGrid } from "../service-grid";
import { SignInCard } from "../sign-in-card";
import { Field, SalesChart, SaleRow, ShopSettingsSheet } from "./agent-parts";

/**
 * Sell for others. Not an agent yet: what it takes (a verified QIE ID or a paid .qie name) and a short
 * application. An agent: the shop, New sale and Bulk sale, what the wallet can still sell, today by Lagos day, the
 * last two weeks, recent sales, CSV, and the storefront link: figures first, then the chart and the tables.
 */

export function AgentScreen() {
  const { address, status } = useConnection();
  const { open } = useConnectSheet();
  const session = useWalletSession();
  const agent = useQuery(agentQuery(address, session.signedIn));
  // A shop's dashboard spreads over two columns on desktop; applying and signing in stay one narrow column.
  const wide = status === "connected" && session.signedIn && Boolean(agent.data?.profile);

  return (
    <div data-wide className={cn("space-y-5 pb-4", !wide && status !== "connected" && "mx-auto w-full max-w-2xl")}>
      <header className="pt-2">
        <h1 className="font-display text-[2.1rem] font-semibold leading-none tracking-[-0.045em]">Sell for others</h1>
        <p className="text-sm text-muted-foreground">
          Airtime, data, power and TV for your customers, at the agent price.{" "}
          <Link href="/shops" className="font-semibold text-foreground underline-offset-4 hover:underline">
            See every shop
          </Link>
        </p>
      </header>

      {status !== "connected" ? (
        <section className="space-y-3 rounded-[28px] bg-butter p-5">
          <p className="font-semibold">Sign in to open your shop</p>
          <p className="text-sm text-muted-foreground">Agents sell to customers who pay cash, and keep part of what Todoku earns.</p>
          <Button onClick={open}>Sign in</Button>
        </section>
      ) : !session.signedIn || agent.error instanceof SignedOutError ? (
        <SignInCard title="Sign in to sell" body="Your shop, sales and customers stay private to your wallet." />
      ) : agent.isPending ? (
        <div className="space-y-3">
          <Skeleton className="h-40 w-full rounded-[28px]" />
          <Skeleton className="h-24 w-full rounded-3xl" />
          <Skeleton className="h-56 w-full rounded-3xl" />
        </div>
      ) : agent.isError ? (
        <section className="rounded-[28px] border border-border bg-card p-5 text-sm">
          <p className="font-semibold">Couldn’t load your shop</p>
          <Button variant="outline" size="sm" className="mt-2" onClick={() => agent.refetch()}>
            Try again
          </Button>
        </section>
      ) : agent.data.profile ? (
        <Dashboard profile={agent.data.profile} />
      ) : (
        <Apply data={agent.data} />
      )}
    </div>
  );
}

// ── Not an agent yet ────────────────────────────────────────────────────────────────────────────

/** The agent price on ₦1,000 of MTN airtime, so the offer is a number, not a percentage. */
function exampleDiscount(share: number): number {
  const mtn = SERVICES.find((s) => s.id === "ng-airtime-mtn");
  return Math.floor((mtn?.commission ?? 0) * 1_000 * share * 100) / 100;
}

function Apply({ data }: { data: AgentResponse }) {
  const queryClient = useQueryClient();
  const q = data.qualification;
  const [form, setForm] = useState({ shopName: "", area: "", phone: "" });
  const apply = useMutation({
    mutationFn: async () => {
      const response = await fetch("/api/agent", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(form),
      });
      const json = (await response.json().catch(() => null)) as { error?: { message?: string } } | null;
      if (!response.ok) throw new Error(json?.error?.message ?? "Couldn’t open your shop");
      return json;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["agent"] }),
  });
  const example = exampleDiscount(data.discountShare);

  // Desktop: the offer and what you need on the left, the form on the right; phones: one column in that order.
  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-2 lg:items-start">
      <div className="space-y-4">
        <section className="rounded-[28px] bg-ink p-5 text-ink-foreground sm:p-6">
          <span className="grid size-11 place-items-center rounded-full bg-mint text-success-ink">
            <Store className="size-5" />
          </span>
          <p className="mt-4 font-display text-2xl font-semibold leading-tight tracking-[-0.04em]">
            Sell bills. Keep {formatNaira(example, { kobo: !Number.isInteger(example) })} on every ₦1,000 of MTN airtime.
          </p>
          <p className="mt-2 text-sm opacity-75">
            You pay the agent price in QIE; your customer pays you cash. Receipts carry your shop’s name and print on 58 or 80 mm paper. If something
            doesn’t arrive, your money comes back on its own.
          </p>
        </section>

        <section aria-labelledby="needs" className="space-y-2 rounded-[28px] border border-border bg-card p-4">
          <h2 id="needs" className="font-semibold">
            What you need (one of these)
          </h2>
          <Requirement
            ok={q.verified}
            icon={BadgeCheck}
            title="A verified QIE ID"
            detail={q.verified ? "Your QIE ID is verified" : "Verify your identity on QIE ID"}
          />
          <Requirement
            ok={Boolean(q.paidName)}
            icon={Gem}
            title="A paid .qie name"
            detail={
              q.paidName
                ? `${q.qieName} is a paid name (checked on chain)`
                : q.qieName
                  ? `${q.qieName} is a free name`
                  : "You don’t have a .qie name yet"
            }
          />
          {!q.ok ? (
            <a
              href={QIE_APIS.qieIdApp}
              target="_blank"
              rel="noreferrer"
              className="mt-1 inline-flex items-center gap-1 text-sm font-semibold underline-offset-4 hover:underline"
            >
              Get one on QIE ID <ArrowUpRight className="size-3.5" />
            </a>
          ) : null}
          {!q.ok && q.qieName ? <p className="text-xs text-muted-foreground">Just verified? It can take up to 10 minutes to show here.</p> : null}
        </section>
      </div>

      <form
        className={cn("space-y-4 rounded-[28px] border border-border bg-card p-5", !q.ok && "opacity-60")}
        onSubmit={(event) => {
          event.preventDefault();
          apply.mutate();
        }}
      >
        <h2 className="font-semibold">Your shop</h2>
        <fieldset disabled={!q.ok || apply.isPending} className="space-y-4">
          <Field label="Shop name">
            <Input
              name="shopName"
              autoComplete="organization"
              value={form.shopName}
              maxLength={AGENT.shopNameMax}
              placeholder="e.g. Mama Ngozi Stores…"
              onChange={(e) => setForm({ ...form, shopName: e.target.value })}
            />
          </Field>
          <Field label="Area">
            <Input
              name="area"
              autoComplete="address-level2"
              value={form.area}
              maxLength={AGENT.areaMax}
              placeholder="e.g. Ikeja, Lagos…"
              onChange={(e) => setForm({ ...form, area: e.target.value })}
            />
          </Field>
          <Field label="Shop phone (printed on receipts)">
            <Input
              type="tel"
              inputMode="tel"
              name="shopPhone"
              autoComplete="tel-national"
              value={form.phone}
              placeholder="e.g. 0803 123 4567…"
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
            />
          </Field>
        </fieldset>
        {apply.error ? <FormError>{apply.error.message}</FormError> : null}
        <Button type="submit" size="lg" className="w-full" disabled={!q.ok} loading={apply.isPending}>
          Open my shop
        </Button>
      </form>
    </div>
  );
}

function Requirement({ ok, icon: Icon, title, detail }: { ok: boolean; icon: typeof BadgeCheck; title: string; detail: string }) {
  return (
    <div className="flex items-center gap-3 rounded-2xl bg-wash p-3">
      <Icon className="size-5 shrink-0 text-success-ink" />
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold">{title}</span>
        <span className="block truncate text-xs text-muted-foreground">{detail}</span>
      </span>
      <span
        className={cn(
          "grid size-6 shrink-0 place-items-center rounded-full",
          ok ? "bg-success text-success-foreground" : "bg-muted text-muted-foreground",
        )}
      >
        {ok ? <Check className="size-3.5" /> : <X className="size-3.5" />}
      </span>
    </div>
  );
}

// ── The shop ────────────────────────────────────────────────────────────────────────────────────

function Dashboard({ profile }: { profile: AgentProfile }) {
  const { address } = useConnection();
  const session = useWalletSession();
  const dashboard = useQuery(agentDashboardQuery(address, session.signedIn));
  const [selling, setSelling] = useState(false);
  const [editing, setEditing] = useState(false);

  // One column on phones that may shrink to the screen (an auto track grew to its widest child, wider than a phone).
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] lg:items-start lg:gap-6">
      <div className="min-w-0 space-y-4">
        <ShopCard profile={profile} onEdit={() => setEditing(true)} />

        {!profile.selling ? (
          <section role="alert" className="flex gap-3 rounded-2xl bg-warning p-3 text-sm text-warning-foreground">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" />
            <div>
              <p className="font-semibold">{profile.reason === "suspended" ? "Your shop is paused" : "No agent price right now"}</p>
              <p>
                {profile.reason === "suspended"
                  ? (profile.statusReason ?? "Todoku paused your shop.")
                  : "Your QIE ID no longer qualifies. Verify it, or hold a paid .qie name, to sell again."}
              </p>
            </div>
          </section>
        ) : null}

        <div className="grid grid-cols-2 gap-3">
          <Button size="lg" className="h-14 rounded-2xl" disabled={!profile.selling} onClick={() => setSelling(true)}>
            <Plus className="size-5" /> New sale
          </Button>
          <Button asChild={profile.selling} size="lg" variant="outline" className="h-14 rounded-2xl" disabled={!profile.selling}>
            {profile.selling ? (
              <Link href="/app/agent/bulk">
                <Layers className="size-5" /> Bulk sale
              </Link>
            ) : (
              <span>
                <Layers className="size-5" /> Bulk sale
              </span>
            )}
          </Button>
        </div>

        <FloatCard />

        {dashboard.data ? (
          <>
            <Today data={dashboard.data} />
            <StorefrontCard profile={profile} data={dashboard.data} />
            <ExportCard days={dashboard.data.days} />
          </>
        ) : dashboard.isPending ? (
          <Skeleton className="h-24 w-full rounded-3xl" />
        ) : null}
      </div>

      <div className="min-w-0 space-y-4">
        {dashboard.isPending ? (
          <div className="space-y-3">
            <Skeleton className="h-52 w-full rounded-3xl" />
            <ListSkeleton rows={3} />
          </div>
        ) : dashboard.data ? (
          <>
            <SalesChart days={dashboard.data.days} />
            <RecentSales data={dashboard.data} />
          </>
        ) : (
          <section className="rounded-[28px] border border-border bg-card p-4 text-sm">
            <p className="font-semibold">Couldn’t load your sales</p>
            <Button variant="outline" size="sm" className="mt-2" onClick={() => dashboard.refetch()}>
              Try again
            </Button>
          </section>
        )}
      </div>

      <ResponsiveSheet open={selling} onOpenChange={setSelling} title="New sale" description="Pick what your customer wants.">
        <div className="pb-2">
          <ServiceGrid sale heading={false} />
        </div>
      </ResponsiveSheet>
      {editing ? <ShopSettingsSheet profile={profile} open={editing} onOpenChange={setEditing} /> : null}
    </div>
  );
}

function ShopCard({ profile, onEdit }: { profile: AgentProfile; onEdit: () => void }) {
  return (
    <section className="flex items-center gap-3 rounded-[28px] bg-wash p-4">
      <span className="grid size-12 shrink-0 place-items-center rounded-full bg-ink text-ink-foreground">
        <Store className="size-5" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-1.5 truncate font-display text-xl font-semibold tracking-[-0.04em]">
          <span className="truncate">{profile.shopName}</span>
          {profile.basis === "verified" ? (
            <BadgeCheck aria-label="Verified on QIE ID" className="size-4 shrink-0 text-success-ink" />
          ) : (
            <Gem aria-label="Paid .qie name" className="size-4 shrink-0 text-success-ink" />
          )}
        </p>
        <p className="truncate text-sm text-muted-foreground">
          {profile.area}
          {profile.qieName ? ` · ${profile.qieName}` : ""}
        </p>
      </div>
      <Button variant="outline" size="sm" className="bg-background" onClick={onEdit}>
        <Settings2 className="size-4" /> Shop
      </Button>
    </section>
  );
}

/** What the wallet can still sell, in naira; a warning below `AGENT.lowBalanceLocal` (C10 low-balance alert). */
function FloatCard() {
  const balances = useBalances();
  const total = balances.totalNaira;
  const low = total !== null && total < AGENT.lowBalanceLocal;
  return (
    <section className={cn("flex items-center gap-3 rounded-3xl p-4", low ? "bg-warning text-warning-foreground" : "border border-border")}>
      <div className="min-w-0 flex-1">
        <p className={cn("text-sm", low ? "font-semibold" : "text-muted-foreground")}>
          {low ? "Running low: top up to keep selling" : "You can sell about"}
        </p>
        {total === null || balances.isLoading ? (
          <Skeleton className="my-0.5 h-7 w-28" />
        ) : (
          <p className="amount font-display text-2xl font-semibold tracking-[-0.04em]">{formatNaira(Math.floor(total))}</p>
        )}
        <p className={cn("text-xs", low ? "" : "text-muted-foreground")}>Your QIE and QUSDC, at today’s price</p>
      </div>
      <Button asChild size="sm" variant={low ? "default" : "outline"}>
        <Link href="/app/get-qie">Get QIE</Link>
      </Button>
    </section>
  );
}

function Today({ data }: { data: AgentDashboard }) {
  const t = data.today;
  return (
    <section aria-labelledby="today" className="space-y-2">
      <h2 id="today" className="px-1 text-sm font-semibold text-muted-foreground">
        Today (Lagos)
      </h2>
      <div className="grid grid-cols-3 gap-2">
        <Tile label="Sales" value={String(t.sales)} />
        <Tile label="Sold" value={formatNaira(t.soldLocal)} />
        <Tile label="You kept" value={formatNaira(t.earnedLocal, { kobo: !Number.isInteger(t.earnedLocal) })} tone="success" />
      </div>
      {t.inProgress || t.refunded ? (
        <p className="px-1 text-xs text-muted-foreground">
          {[t.inProgress ? `${t.inProgress} on the way` : null, t.refunded ? `${t.refunded} refunded to you` : null].filter(Boolean).join(" · ")}
        </p>
      ) : null}
    </section>
  );
}

function Tile({ label, value, tone }: { label: string; value: string; tone?: "success" }) {
  return (
    <div className="rounded-2xl border border-border p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={cn("amount mt-0.5 truncate font-display text-lg font-semibold tracking-[-0.04em]", tone === "success" && "text-success-ink")}>
        {value}
      </p>
    </div>
  );
}

function RecentSales({ data }: { data: AgentDashboard }) {
  return (
    <section aria-labelledby="recent-sales" className="space-y-1">
      <div className="flex items-center justify-between px-1">
        <h2 id="recent-sales" className="text-sm font-semibold text-muted-foreground">
          Recent sales
        </h2>
        <Link href="/app/orders" className="text-sm font-semibold text-muted-foreground hover:text-foreground">
          All orders
        </Link>
      </div>
      {data.recent.length === 0 ? (
        <p className="rounded-3xl border border-dashed border-border p-5 text-center text-sm text-muted-foreground">
          Your first sale shows up here. Tap New sale when a customer walks in.
        </p>
      ) : (
        <ul>
          {data.recent.map((sale) => (
            <li key={sale.id}>
              <SaleRow sale={sale} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/**
 * Sales as CSV for a Lagos-date range. A plain link: the browser downloads it with the session cookie. The
 * dates come from the server's own Lagos days, so a phone with a wrong clock still asks for the right ones.
 */
function ExportCard({ days }: { days: AgentDashboard["days"] }) {
  const today = days[days.length - 1].day;
  const monthStart = `${today.slice(0, 8)}01`;
  const twoWeeks = days[0].day;
  const ranges = [
    { label: "Today", from: today, to: today },
    { label: "Last 14 days", from: twoWeeks, to: today },
    { label: "This month", from: monthStart, to: today },
    { label: "Everything", from: null, to: null },
  ];
  return (
    <section aria-labelledby="export" className="space-y-2 rounded-[28px] border border-border bg-card p-4">
      <h2 id="export" className="flex items-center gap-2 font-semibold">
        <Download className="size-4" /> Sales report (CSV)
      </h2>
      <p className="text-sm text-muted-foreground">Customer, face value, what you paid and what you kept, by Lagos date.</p>
      <div className="flex flex-wrap gap-2">
        {ranges.map((r) => (
          <a
            key={r.label}
            href={`/api/agent/sales${r.from ? `?from=${r.from}&to=${r.to}` : ""}`}
            className="rounded-full border border-border px-3 py-1.5 text-sm font-semibold transition-colors hover:bg-muted"
          >
            {r.label}
          </a>
        ))}
      </div>
    </section>
  );
}

function StorefrontCard({ profile, data }: { profile: AgentProfile; data: AgentDashboard }) {
  const { copy, copied } = useCopy();
  const url = `${clientEnv.NEXT_PUBLIC_APP_URL.replace(/\/$/, "")}/a/${profile.handle}`;
  const share = Math.round(AGENT.shopShare * 100);
  const canShare = typeof navigator !== "undefined" && "share" in navigator;
  return (
    <section aria-labelledby="storefront" className="space-y-3 rounded-[28px] border border-border bg-card p-4">
      <div>
        <h2 id="storefront" className="font-semibold">
          Your page
        </h2>
        <p className="text-sm text-muted-foreground">
          Customers who buy through it pay the normal price; you earn {share}% of what Todoku makes on their bills, in QIE.
        </p>
      </div>
      <div className="flex items-center gap-2 rounded-2xl bg-wash p-2 pl-3">
        <Link
          href={`/a/${profile.handle}`}
          translate="no"
          className="min-w-0 flex-1 truncate text-sm font-semibold underline-offset-4 hover:underline"
        >
          {url.replace(/^https?:\/\//, "")}
        </Link>
        <Button size="sm" variant="outline" className="bg-background" onClick={() => copy(url, "Shop link")}>
          {copied ? <Check className="size-4" /> : <Copy className="size-4" />} {copied ? "Copied" : "Copy"}
        </Button>
        {canShare ? (
          <Button
            size="sm"
            variant="outline"
            className="bg-background"
            aria-label="Share"
            onClick={() =>
              navigator.share({ title: profile.shopName, text: `Buy airtime, data and bills at ${profile.shopName}`, url }).catch(() => undefined)
            }
          >
            <Share2 className="size-4" />
          </Button>
        ) : null}
      </div>
      <dl className="grid grid-cols-2 gap-2 text-sm">
        <div className="rounded-2xl border border-border p-3">
          <dt className="text-xs text-muted-foreground">Delivered through it</dt>
          <dd className="amount font-semibold">{data.storefront.orders}</dd>
        </div>
        <div className="rounded-2xl border border-border p-3">
          <dt className="text-xs text-muted-foreground">Earned from it</dt>
          <dd className="amount font-semibold">{formatNaira(data.storefront.earnedLocal, { kobo: true })} in QIE</dd>
        </div>
      </dl>
    </section>
  );
}
