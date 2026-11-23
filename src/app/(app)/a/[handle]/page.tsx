import { BadgeCheck, ChevronRight, Gem, GraduationCap, ShieldCheck, Smartphone, Store, Tv, Wifi, Zap } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { Button } from "@/components/ui/button";
import { formatDuration, formatPercent } from "@/lib/format";
import { storefront } from "@/server/agents";

/**
 * A shop's storefront (C10): who they are (name, area, QIE ID badges), what they sell, their own delivery record,
 * and "Buy through this shop". Buying through it costs the customer nothing extra: the shop earns a share of what
 * Todoku makes on those bills, and a brand-new wallet counts as the shop's invite.
 */

const KINDS: Record<string, { title: string; icon: typeof Zap }> = {
  airtime: { title: "Airtime", icon: Smartphone },
  data: { title: "Data", icon: Wifi },
  electricity: { title: "Electricity", icon: Zap },
  tv: { title: "TV", icon: Tv },
  exam: { title: "Exam PINs", icon: GraduationCap },
};

export async function generateMetadata({ params }: { params: Promise<{ handle: string }> }): Promise<Metadata> {
  const shop = await storefront((await params).handle).catch(() => null);
  if (!shop) return { title: "Shop" };
  return {
    title: `${shop.shopName} · ${shop.area}`,
    description: `Buy airtime, data, electricity and TV from ${shop.shopName} in ${shop.area}, paid with QIE. Delivered, or your money comes back.`,
  };
}

export default async function StorefrontPage({ params }: { params: Promise<{ handle: string }> }) {
  const shop = await storefront((await params).handle);
  if (!shop) notFound();
  const query = `shop=${encodeURIComponent(shop.handle)}&ref=${encodeURIComponent(shop.invite)}`;
  const since = new Date(shop.since).toLocaleDateString("en-NG", { month: "long", year: "numeric" });

  return (
    <div className="mx-auto max-w-md space-y-5 pb-8 pt-2">
      <section className="rounded-[28px] bg-ink p-6 text-ink-foreground">
        <span className="grid size-12 place-items-center rounded-full bg-lime text-forest">
          <Store className="size-5" />
        </span>
        <h1 className="mt-4 font-display text-3xl font-extrabold leading-tight tracking-tight">{shop.shopName}</h1>
        <p className="mt-1 text-sm opacity-75">
          {shop.area} · on Todoku since {since}
        </p>
        {/* The badge is what lets the shop sell: shown only while it still holds. */}
        {shop.open ? (
          <p className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-sm font-semibold">
            {shop.basis === "verified" ? <BadgeCheck className="size-4 text-lime" /> : <Gem className="size-4 text-lime" />}
            {shop.basis === "verified" ? "Verified on QIE ID" : "Paid .qie name"}
            {shop.qieName ? <span className="font-normal opacity-75">· {shop.qieName}</span> : null}
          </p>
        ) : null}
      </section>

      {!shop.open ? (
        <section className="rounded-2xl bg-warning p-4 text-sm text-warning-foreground">
          <p className="font-semibold">This shop is paused</p>
          <p>You can still pay your bills on Todoku directly.</p>
        </section>
      ) : null}

      <section aria-label="Delivery record" className="grid grid-cols-3 gap-2">
        <Stat label="Delivered" value={String(shop.stats.delivered)} />
        <Stat label="Success" value={formatPercent(shop.stats.successRate)} />
        <Stat label="Usual time" value={formatDuration(shop.stats.medianSeconds)} />
      </section>
      <p className="-mt-3 px-1 text-xs text-muted-foreground">This shop&apos;s orders over the last 90 days.</p>

      <section aria-labelledby="sells" className="space-y-3">
        <h2 id="sells" className="font-display text-xl font-bold tracking-tight">
          Buy here
        </h2>
        <ul className="grid grid-cols-2 gap-3">
          {shop.offers.map((kind, i) => {
            const k = KINDS[kind];
            if (!k) return null;
            const Icon = k.icon;
            const odd = shop.offers.length % 2 === 1 && i === shop.offers.length - 1;
            return (
              <li key={kind} className={odd ? "col-span-2" : undefined}>
                {shop.open ? (
                  <Link
                    href={`/app/pay/${kind}?${query}`}
                    className="group flex items-center gap-3 rounded-3xl border border-border p-4 transition-colors hover:bg-muted"
                  >
                    <span className="grid size-10 place-items-center rounded-full bg-wash">
                      <Icon className="size-5 text-forest dark:text-lime" />
                    </span>
                    <span className="flex-1 font-semibold">{k.title}</span>
                    <ChevronRight className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
                  </Link>
                ) : (
                  <span className="flex items-center gap-3 rounded-3xl border border-border p-4 opacity-60">
                    <span className="grid size-10 place-items-center rounded-full bg-wash">
                      <Icon className="size-5" />
                    </span>
                    <span className="font-semibold">{k.title}</span>
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      {shop.open ? (
        <Button asChild size="lg" className="w-full">
          <Link href={`/app?${query}`}>Buy through {shop.shopName}</Link>
        </Button>
      ) : null}

      <section className="flex gap-3 rounded-3xl border border-border p-4">
        <ShieldCheck className="mt-0.5 size-5 shrink-0 text-success-ink" />
        <p className="text-sm text-muted-foreground">
          <span className="font-semibold text-foreground">Same prices, same promise.</span> You pay with QIE from your own wallet.
          The money waits in an escrow on QIE and goes out only once your bill has arrived; if it fails, it comes back to you on its
          own.
        </p>
      </section>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-border p-3 text-center">
      <p className="amount font-display text-xl font-bold tracking-tight">{value}</p>
      <p className="text-xs text-muted-foreground">{label}</p>
    </div>
  );
}
