"use client";

import { useState } from "react";

import { cn } from "@/lib/utils";

/**
 * Orders finished per day, last 30 days: delivered (green) under refunded (blue), stacked from one baseline.
 * Specs from the dataviz rules: columns at most 24px wide with a 4px rounded top and a square base, a 2px gap
 * between segments, hairline gridlines at clean ticks, a legend (two series), a tooltip per day on hover and
 * focus, and a table view. Colours are theme tokens validated for light and dark.
 */

export interface TrendPoint {
  day: string;
  delivered: number;
  refunded: number;
}

const dayLabel = new Intl.DateTimeFormat("en-NG", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const shortDay = new Intl.DateTimeFormat("en-NG", { day: "numeric", month: "short", timeZone: "UTC" });

function niceMax(value: number): number {
  if (value <= 4) return 4;
  const step = 10 ** Math.floor(Math.log10(value));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * step >= value) return m * step;
  return 10 * step;
}

export function TrendChart({ points }: { points: TrendPoint[] }) {
  const [active, setActive] = useState<number | null>(null);
  const max = niceMax(Math.max(...points.map((p) => p.delivered + p.refunded), 0));
  const ticks = [0, max / 2, max];
  const total = points.reduce((n, p) => n + p.delivered + p.refunded, 0);
  const shown = active !== null ? points[active] : null;

  return (
    <figure className="space-y-3">
      <figcaption className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
        <Legend className="bg-chart-delivered" label="Delivered" />
        <Legend className="bg-chart-refunded" label="Refunded" />
        <span className="ml-auto text-muted-foreground" aria-live="polite">
          {shown
            ? `${dayLabel.format(new Date(shown.day))}: ${shown.delivered} delivered, ${shown.refunded} refunded`
            : `${total} finished in ${points.length} days`}
        </span>
      </figcaption>

      <div className="relative h-44 pl-8" onMouseLeave={() => setActive(null)}>
        {/* Gridlines and y-axis ticks (hairline, recessive). */}
        {ticks.map((t) => (
          <div
            key={t}
            className="pointer-events-none absolute inset-x-0 pl-8"
            style={{ bottom: `${(t / max) * 100}%` }}
            aria-hidden
          >
            <span className="absolute -top-2 left-0 w-6 text-right text-[11px] tabular-nums text-muted-foreground">{t}</span>
            <div className="h-px bg-border" />
          </div>
        ))}

        <div className="relative flex h-full items-end gap-[2px]">
          {points.map((p, i) => {
            const both = p.delivered > 0 && p.refunded > 0;
            const label = `${dayLabel.format(new Date(p.day))}: ${p.delivered} delivered, ${p.refunded} refunded`;
            return (
              <button
                key={p.day}
                type="button"
                aria-label={label}
                onMouseEnter={() => setActive(i)}
                onFocus={() => setActive(i)}
                onBlur={() => setActive(null)}
                className={cn(
                  "group flex h-full min-w-0 flex-1 flex-col items-center justify-end rounded-sm outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring",
                  active === i ? "bg-muted" : "",
                  "focus-visible:ring-2 focus-visible:ring-ring/50",
                )}
              >
                <span className={cn("flex w-full max-w-6 flex-col justify-end", both && "gap-[2px]")} style={{ height: `${((p.delivered + p.refunded) / max) * 100}%` }}>
                  {p.refunded > 0 ? (
                    <span className="w-full rounded-t-[4px] bg-chart-refunded" style={{ flexGrow: p.refunded }} />
                  ) : null}
                  {p.delivered > 0 ? (
                    <span
                      className={cn("w-full bg-chart-delivered", p.refunded === 0 && "rounded-t-[4px]")}
                      style={{ flexGrow: p.delivered }}
                    />
                  ) : null}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex justify-between pl-8 text-[11px] text-muted-foreground" aria-hidden>
        <span>{points[0] ? shortDay.format(new Date(points[0].day)) : ""}</span>
        <span>{points.at(-1) ? "Today" : ""}</span>
      </div>

      <details className="text-sm">
        <summary className="cursor-pointer font-semibold text-muted-foreground hover:text-foreground">Show as a table</summary>
        <div className="mt-2 max-h-64 overflow-auto rounded-2xl border border-border">
          <table className="w-full text-left tabular-nums">
            <thead className="sticky top-0 bg-card text-muted-foreground">
              <tr>
                <th className="px-3 py-2 font-medium">Day</th>
                <th className="px-3 py-2 text-right font-medium">Delivered</th>
                <th className="px-3 py-2 text-right font-medium">Refunded</th>
              </tr>
            </thead>
            <tbody>
              {[...points].reverse().map((p) => (
                <tr key={p.day} className="border-t border-border">
                  <td className="px-3 py-1.5">{dayLabel.format(new Date(p.day))}</td>
                  <td className="px-3 py-1.5 text-right">{p.delivered}</td>
                  <td className="px-3 py-1.5 text-right">{p.refunded}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}

function Legend({ className, label }: { className: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 font-medium">
      <span className={cn("size-2.5 rounded-[3px]", className)} aria-hidden />
      {label}
    </span>
  );
}
