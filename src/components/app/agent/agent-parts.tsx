"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ChevronRight, Layers, Table2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FormError } from "@/components/ui/form-error";
import { AGENT } from "@/config/constants";
import { formatNaira } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { AgentProfile, DayTotals, SaleItem } from "@/server/agents";

import { useConnectSheet } from "../connect-sheet";
import { StatusPill } from "../orders/order-row";
import { OperatorLogo } from "../pay/operator-logo";
import { ResponsiveSheet } from "../responsive-sheet";

const RETURNED = new Set(["refunded", "reclaimed"]);
const when = new Intl.DateTimeFormat("en-NG", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Africa/Lagos" });

/** One sale: who it was for (the agent's note), what, the face value and what the agent kept. */
export function SaleRow({ sale }: { sale: SaleItem }) {
  const returned = RETURNED.has(sale.status);
  const what = [sale.service.shortName, sale.service.kind === "data" ? "data" : sale.service.kind === "airtime" ? "airtime" : null]
    .filter(Boolean)
    .join(" ");
  return (
    <Link
      href={`/app/orders/${sale.id}`}
      className="group flex items-center gap-3 rounded-2xl px-2 py-2.5 transition-colors hover:bg-muted"
    >
      <OperatorLogo name={sale.service.shortName} logo={sale.service.logo} className="size-10" />
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5 truncate font-semibold">
          <span className="truncate">{sale.customerLabel ?? what}</span>
          {sale.batchId ? <Layers aria-label="Bulk sale" className="size-3.5 shrink-0 text-muted-foreground" /> : null}
        </span>
        <span className="block truncate text-sm text-muted-foreground">
          {sale.customerLabel ? `${what} · ` : ""}
          {sale.recipientLast4 ? `•••• ${sale.recipientLast4} · ` : ""}
          {when.format(new Date(sale.at))}
        </span>
      </span>
      <span className="flex flex-col items-end gap-1">
        <span className={cn("amount font-semibold", returned && "text-muted-foreground line-through decoration-1")}>
          {formatNaira(sale.amountLocal)}
        </span>
        <StatusPill status={sale.status as never} />
      </span>
      <ChevronRight className="hidden size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5 md:block" />
    </Link>
  );
}

const dayShort = new Intl.DateTimeFormat("en-NG", { day: "numeric", month: "short", timeZone: "UTC" });
const dayLong = new Intl.DateTimeFormat("en-NG", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

function niceMax(value: number): number {
  if (value <= 1_000) return 1_000;
  const step = 10 ** Math.floor(Math.log10(value));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * step >= value) return m * step;
  return 10 * step;
}

function compactNaira(value: number): string {
  if (value >= 1_000_000) return `₦${(value / 1_000_000).toLocaleString("en-NG", { maximumFractionDigits: 1 })}m`;
  if (value >= 1_000) return `₦${(value / 1_000).toLocaleString("en-NG", { maximumFractionDigits: 1 })}k`;
  return `₦${value}`;
}

/**
 * Naira sold per Lagos day (one series, so the title names it and there is no legend). Dataviz rules: columns at
 * most 24px with a 4px rounded top on a square base, hairline gridlines at clean ticks, a tooltip per day on hover
 * and focus, and a table view of the same numbers.
 */
export function SalesChart({ days }: { days: DayTotals[] }) {
  const [active, setActive] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  const max = niceMax(Math.max(...days.map((d) => d.soldLocal), 0));
  const ticks = [0, max / 2, max];
  const shown = active !== null ? days[active] : null;
  const total = days.reduce((n, d) => n + d.soldLocal, 0);
  const kept = days.reduce((n, d) => n + d.earnedLocal, 0);

  return (
    <section aria-labelledby="sold-days" className="space-y-3 rounded-[28px] border border-border bg-card p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 id="sold-days" className="font-semibold">
            Sold, last {days.length} days
          </h2>
          <p className="text-sm text-muted-foreground" aria-live="polite">
            {shown
              ? `${dayLong.format(new Date(shown.day))}: ${formatNaira(shown.soldLocal)} · ${shown.sales} sales · kept ${formatNaira(shown.earnedLocal, { kobo: true })}`
              : `${formatNaira(total)} · you kept ${formatNaira(kept, { kobo: !Number.isInteger(kept) })}`}
          </p>
        </div>
        <Button variant="ghost" size="sm" onClick={() => setTable((t) => !t)} aria-pressed={table}>
          <Table2 className="size-4" /> {table ? "Chart" : "Table"}
        </Button>
      </div>

      {table ? (
        <div className="max-h-72 overflow-y-auto">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-background text-left text-xs text-muted-foreground">
              <tr>
                <th className="py-1.5 font-medium">Day</th>
                <th className="py-1.5 text-right font-medium">Sales</th>
                <th className="py-1.5 text-right font-medium">Sold</th>
                <th className="py-1.5 text-right font-medium">Kept</th>
              </tr>
            </thead>
            <tbody className="amount divide-y divide-border">
              {[...days].reverse().map((d) => (
                <tr key={d.day}>
                  <td className="py-1.5">{dayLong.format(new Date(d.day))}</td>
                  <td className="py-1.5 text-right">{d.sales}</td>
                  <td className="py-1.5 text-right">{formatNaira(d.soldLocal)}</td>
                  <td className="py-1.5 text-right">{formatNaira(d.earnedLocal, { kobo: true })}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="relative h-40 pl-10" onMouseLeave={() => setActive(null)}>
          {ticks.map((t) => (
            <div key={t} className="pointer-events-none absolute inset-x-0 pl-10" style={{ bottom: `${(t / max) * 100}%` }} aria-hidden>
              <span className="absolute -top-2 left-0 w-8 text-right text-[11px] tabular-nums text-muted-foreground">
                {compactNaira(t)}
              </span>
              <div className="h-px bg-border" />
            </div>
          ))}
          <ol className="relative flex h-full items-end gap-1">
            {days.map((d, i) => (
              <li key={d.day} className="flex h-full flex-1 items-end justify-center">
                <button
                  type="button"
                  aria-label={`${dayLong.format(new Date(d.day))}: ${formatNaira(d.soldLocal)} sold`}
                  onMouseEnter={() => setActive(i)}
                  onFocus={() => setActive(i)}
                  onBlur={() => setActive(null)}
                  className="flex h-full w-full max-w-6 items-end justify-center rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span
                    className={cn(
                      "block w-full rounded-t-[4px] bg-chart-delivered transition-opacity",
                      active !== null && active !== i && "opacity-40",
                      d.soldLocal === 0 && "bg-border",
                    )}
                    style={{ height: d.soldLocal > 0 ? `max(3px, ${(d.soldLocal / max) * 100}%)` : "2px" }}
                  />
                </button>
              </li>
            ))}
          </ol>
          <div className="mt-1 flex justify-between pl-0 text-[11px] text-muted-foreground" aria-hidden>
            <span>{dayShort.format(new Date(days[0].day))}</span>
            <span>Today</span>
          </div>
        </div>
      )}
    </section>
  );
}

const KIND_LABEL: Record<string, string> = {
  airtime: "Airtime",
  data: "Data",
  electricity: "Electricity",
  tv: "TV",
  exam: "Exam PINs",
};

/** The storefront editor and printer setting (C10): name, area, phone, link, what the shop lists, paper width. */
export function ShopSettingsSheet({
  profile,
  open,
  onOpenChange,
}: {
  profile: AgentProfile;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState({
    shopName: profile.shopName,
    area: profile.area,
    phone: profile.phone,
    handle: profile.handle,
    offers: profile.offers,
    printWidth: profile.printWidth,
  });
  const save = useMutation({
    mutationFn: async () => {
      const response = await fetch("/api/agent", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(form),
      });
      const json = (await response.json().catch(() => null)) as { error?: { message?: string } } | null;
      if (!response.ok) throw new Error(json?.error?.message ?? "Couldn’t save");
      return json;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["agent"] });
      void queryClient.invalidateQueries({ queryKey: ["agent-dashboard"] });
      onOpenChange(false);
    },
  });
  const toggle = (kind: string) =>
    setForm((f) => ({ ...f, offers: f.offers.includes(kind) ? f.offers.filter((k) => k !== kind) : [...f.offers, kind] }));

  return (
    <ResponsiveSheet open={open} onOpenChange={onOpenChange} title="Your shop" description="What customers see on your page and receipts.">
      <form
        className="space-y-4 pb-2"
        onSubmit={(event) => {
          event.preventDefault();
          save.mutate();
        }}
      >
        <Field label="Shop name">
          <Input name="shopName" autoComplete="organization" value={form.shopName} maxLength={AGENT.shopNameMax} onChange={(e) => setForm({ ...form, shopName: e.target.value })} />
        </Field>
        <Field label="Area">
          <Input name="area" autoComplete="address-level2" value={form.area} maxLength={AGENT.areaMax} onChange={(e) => setForm({ ...form, area: e.target.value })} />
        </Field>
        <Field label="Shop phone (printed on receipts)">
          <Input type="tel" inputMode="tel" name="shopPhone" autoComplete="tel-national" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
        </Field>
        <Field label="Page link">
          <div className="flex items-center rounded-xl border border-input pl-3 text-sm focus-within:ring-2 focus-within:ring-ring">
            <span className="text-muted-foreground">/a/</span>
            <input
              name="handle"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              className="h-11 min-w-0 flex-1 bg-transparent pr-3 outline-none"
              value={form.handle}
              onChange={(e) => setForm({ ...form, handle: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "") })}
            />
          </div>
        </Field>
        <fieldset className="space-y-2">
          <legend className="text-sm font-semibold">On your page</legend>
          <div className="flex flex-wrap gap-2">
            {Object.entries(KIND_LABEL).map(([kind, label]) => {
              const on = form.offers.includes(kind);
              return (
                <button
                  key={kind}
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggle(kind)}
                  className={cn(
                    "rounded-full border px-3 py-1.5 text-sm font-semibold transition-colors",
                    on ? "border-foreground bg-foreground text-background" : "border-border text-muted-foreground hover:bg-muted",
                  )}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </fieldset>
        <fieldset className="space-y-2">
          <legend className="text-sm font-semibold">Receipt printer paper</legend>
          <div className="grid grid-cols-2 gap-2">
            {AGENT.printWidthsMm.map((w) => (
              <button
                key={w}
                type="button"
                aria-pressed={form.printWidth === w}
                onClick={() => setForm({ ...form, printWidth: w })}
                className={cn(
                  "rounded-2xl border p-3 text-left text-sm transition-colors",
                  form.printWidth === w ? "border-foreground" : "border-border hover:bg-muted",
                )}
              >
                <span className="block font-semibold">{`${w}\u00a0mm`}</span>
                <span className="text-xs text-muted-foreground">{w === 58 ? "Small handheld printers" : "Counter printers"}</span>
              </button>
            ))}
          </div>
        </fieldset>
        {save.error ? <FormError>{save.error.message}</FormError> : null}
        <Button type="submit" size="lg" className="w-full" loading={save.isPending}>
          Save shop
        </Button>
      </form>
    </ResponsiveSheet>
  );
}

export function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block space-y-1.5">
      <span className="text-sm font-semibold">{label}</span>
      {children}
    </label>
  );
}

/** Agent screens need the shop's wallet: asked for first, before signing in. */
export function ConnectPrompt({ title, body }: { title: string; body: string }) {
  const { open } = useConnectSheet();
  return (
    <section className="space-y-3 rounded-3xl bg-wash p-5">
      <p className="font-semibold">{title}</p>
      <p className="text-sm text-muted-foreground">{body}</p>
      <Button onClick={open}>Connect wallet</Button>
    </section>
  );
}
