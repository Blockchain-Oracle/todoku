import { ArrowUpRight, Store } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";

import { Button } from "@/components/ui/button";
import { shopDirectory } from "@/server/agents";

export const metadata: Metadata = {
  title: "Shops",
  description: "Shops that sell airtime, data, electricity and TV through Todoku: buy from one near you, or open your own.",
};

/**
 * The shops directory (S5, "there's no route for shops"): every active Todoku shop with its area and storefront.
 * A customer buys through a shop's storefront (the shop earns a share); a would-be shop opens one in the app.
 */
export default async function ShopsPage() {
  await connection();
  const shops = await shopDirectory().catch(() => null);
  return (
    <div className="space-y-5 pb-8 pt-2">
      <header className="space-y-2">
        <h1 className="font-display text-3xl font-semibold tracking-[-0.04em]">Shops</h1>
        <p className="text-sm text-muted-foreground">Buy your bills through a shop near you, or sell for others and keep part of every sale.</p>
        <div className="flex flex-wrap gap-2 pt-1">
          <Button asChild>
            <Link href="/app/agent">
              <Store className="size-4" /> Open your shop
            </Link>
          </Button>
        </div>
      </header>
      {shops === null ? (
        <p className="rounded-3xl bg-wash p-5 text-sm text-muted-foreground">The shop list didn’t load. Refresh in a moment.</p>
      ) : shops.length === 0 ? (
        <p className="rounded-3xl bg-wash p-5 text-sm text-muted-foreground">No shops yet. Be the first in your area.</p>
      ) : (
        <ul className="divide-y divide-border overflow-hidden rounded-3xl border border-border bg-card">
          {shops.map((s) => (
            <li key={s.handle}>
              <Link href={`/a/${s.handle}`} className="flex items-center gap-3 px-4 py-3 hover:bg-wash">
                <span className="grid size-10 shrink-0 place-items-center rounded-full bg-mint text-success-ink">
                  <Store className="size-4" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{s.shopName}</span>
                  <span className="block truncate text-sm text-muted-foreground">{s.area}</span>
                </span>
                <ArrowUpRight className="size-4 text-muted-foreground" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
