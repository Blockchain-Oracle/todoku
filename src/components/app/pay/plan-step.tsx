"use client";

import { useQuery } from "@tanstack/react-query";
import { RotateCw, Search } from "lucide-react";
import { useMemo, useState } from "react";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { ServiceEntry } from "@/config/services";
import { formatNaira } from "@/lib/format";
import { type PlanView, VALIDITY_BUCKETS, type ValidityBucket, validityBucket, validityLabel } from "@/lib/plans";
import { plansQuery } from "@/lib/query-keys";
import { cn } from "@/lib/utils";
import { radioKeys } from "@/lib/radio-keys";

import { RecipientLine } from "./recipient-line";

/**
 * Data plan picker: the network's live plans, filtered by how long they last and searchable, cheapest first.
 * Size is the headline (what people compare), then validity, then the price on the right. Tapping a plan opens
 * the review straight away.
 */

export function PlanStep({
  service,
  phone,
  onChangeRecipient,
  onPick,
}: {
  service: ServiceEntry;
  phone: string;
  onChangeRecipient: () => void;
  onPick: (plan: PlanView) => void;
}) {
  const plans = useQuery(plansQuery(service.id));
  const [bucket, setBucket] = useState<ValidityBucket | "all">("all");
  const [search, setSearch] = useState("");

  const all = useMemo(() => plans.data?.plans ?? [], [plans.data]);
  const buckets = useMemo(
    () => VALIDITY_BUCKETS.filter((b) => all.some((p) => validityBucket(p.validityDays) === b.id)),
    [all],
  );
  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return all.filter(
      (p) =>
        (bucket === "all" || validityBucket(p.validityDays) === bucket) &&
        (!q || p.name.toLowerCase().includes(q) || (p.size ?? "").toLowerCase().includes(q)),
    );
  }, [all, bucket, search]);

  return (
    <div className="flex flex-1 flex-col gap-4">
      <RecipientLine service={service} phone={phone} onChange={onChangeRecipient} />

      <div className="relative">
        <Search className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <input
          type="search"
              autoComplete="off"
              spellCheck={false}
              enterKeyHint="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search plans, e.g. 2GB…"
          aria-label="Search plans"
          className="h-11 w-full rounded-full border border-border bg-card pl-10 pr-4 text-base outline-none md:text-[15px] focus-visible:ring-[3px] focus-visible:ring-ring/40"
        />
      </div>

      {buckets.length > 1 ? (
        <div role="radiogroup" onKeyDown={radioKeys} aria-label="How long it lasts" className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
          {[{ id: "all" as const, label: "All" }, ...buckets].map((b) => (
            <button
              key={b.id}
              type="button"
              role="radio"
              aria-checked={bucket === b.id}
              tabIndex={bucket === b.id ? 0 : -1}
              onClick={() => setBucket(b.id)}
              className={cn(
                "shrink-0 rounded-full border px-4 py-1.5 text-sm font-semibold transition-colors",
                bucket === b.id ? "border-foreground bg-foreground text-background" : "border-border hover:bg-muted",
              )}
            >
              {b.label}
            </button>
          ))}
        </div>
      ) : null}

      {plans.isPending ? (
        <ul className="space-y-2" aria-busy>
          {Array.from({ length: 6 }, (_, i) => (
            <li key={i}>
              <Skeleton className="h-[68px] w-full rounded-2xl" />
            </li>
          ))}
        </ul>
      ) : plans.isError ? (
        <div className="flex flex-col items-center gap-3 rounded-3xl bg-wash px-6 py-8 text-center">
          <p className="font-semibold">Couldn’t load {service.shortName} plans</p>
          <p className="text-sm text-muted-foreground">The network’s plan list didn’t answer. Try again.</p>
          <Button variant="outline" onClick={() => plans.refetch()}>
            <RotateCw className="size-4" /> Try again
          </Button>
        </div>
      ) : shown.length === 0 ? (
        <div className="flex flex-col items-center gap-3 py-8 text-center text-sm text-muted-foreground">
          No plan matches “{search}”.
          <Button variant="outline" size="sm" onClick={() => setSearch("")}>
            Clear search
          </Button>
        </div>
      ) : (
        <ul className="space-y-2">
          {shown.map((plan) => (
            <li key={plan.code}>
              <PlanRow plan={plan} onPick={() => onPick(plan)} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function PlanRow({ plan, onPick }: { plan: PlanView; onPick: () => void }) {
  const validity = validityLabel(plan.validityDays);
  const title = plan.size ?? plan.detail ?? plan.name;
  const sub = [validity, plan.size ? plan.detail : null].filter(Boolean).join(" · ");
  return (
    <button
      type="button"
      onClick={onPick}
      className="flex w-full items-center gap-3 rounded-2xl border border-border bg-card px-4 py-3 text-left transition-colors hover:bg-muted"
    >
      <span className="min-w-0 flex-1">
        <span className="amount block truncate font-display text-lg font-semibold tracking-[-0.04em]">{title}</span>
        <span className="block truncate text-sm text-muted-foreground">{sub || plan.name}</span>
      </span>
      <span className="amount shrink-0 font-semibold">{formatNaira(plan.amount)}</span>
    </button>
  );
}
