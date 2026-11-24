"use client";

import { Check, ChevronDown, Search } from "lucide-react";
import { useMemo, useState } from "react";

import { Button } from "@/components/ui/button";
import { SERVICES, type ServiceEntry } from "@/config/services";
import { cn } from "@/lib/utils";

import { ResponsiveSheet } from "../responsive-sheet";
import { OperatorLogo } from "./operator-logo";

/**
 * Which DisCo (Wise's "Choose a payment method" list, Refero 595a5a65: one row per choice with a line of detail).
 * Twelve companies with look-alike names, so each row says where it serves and search matches places too
 * ("Lekki" finds Eko Electric).
 */

export const DISCOS: readonly ServiceEntry[] = SERVICES.filter((s) => s.kind === "electricity" && s.country === "NG");

export function DiscoPicker({ value, onChange }: { value: ServiceEntry | null; onChange: (disco: ServiceEntry) => void }) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return DISCOS;
    return DISCOS.filter((d) => `${d.name} ${d.shortName} ${d.areas ?? ""}`.toLowerCase().includes(q));
  }, [search]);

  return (
    <div className="space-y-2">
      <p className="text-sm font-semibold text-muted-foreground">Electricity company</p>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-label={value ? `Electricity company: ${value.name}. Change` : "Choose your electricity company"}
        className="flex w-full items-center gap-3 rounded-2xl border border-border bg-card p-3 text-left transition-colors hover:bg-muted"
      >
        {value ? (
          <>
            <OperatorLogo name={value.shortName} logo={value.logo} className="size-10" />
            <span className="min-w-0 flex-1">
              <span translate="no" className="block font-semibold">
                {value.name} <span className="font-normal text-muted-foreground">· {value.shortName}</span>
              </span>
              <span className="block truncate text-xs text-muted-foreground">{value.areas}</span>
            </span>
          </>
        ) : (
          <span className="flex-1 py-2 font-semibold">Choose your DisCo</span>
        )}
        <ChevronDown className="size-4 shrink-0 text-muted-foreground" />
      </button>

      <ResponsiveSheet open={open} onOpenChange={setOpen} title="Your DisCo" description="The company on your bill or meter card.">
        <div className="space-y-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <input
              type="search"
              name="disco-search"
              autoComplete="off"
              spellCheck={false}
              enterKeyHint="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search a company or a place…"
              aria-label="Search DisCos"
              className="h-11 w-full rounded-full border border-border bg-card pl-10 pr-4 text-base outline-none md:text-[15px] focus-visible:ring-[3px] focus-visible:ring-ring/40"
            />
          </div>
          <p role="status" className="sr-only">
            {search ? `${shown.length} ${shown.length === 1 ? "DisCo" : "DisCos"} match` : ""}
          </p>
          <ul aria-label="DisCos" className="-mx-1 max-h-[55dvh] space-y-1 overflow-y-auto overscroll-contain px-1 pb-2">
            {shown.map((d) => {
              const active = value?.id === d.id;
              return (
                <li key={d.id}>
                  <button
                    type="button"
                    aria-current={active || undefined}
                    onClick={() => {
                      onChange(d);
                      setOpen(false);
                      setSearch("");
                    }}
                    className={cn(
                      "flex w-full items-center gap-3 rounded-2xl p-2.5 text-left transition-colors",
                      active ? "bg-wash" : "hover:bg-muted",
                    )}
                  >
                    <OperatorLogo name={d.shortName} logo={d.logo} className="size-10" />
                    <span className="min-w-0 flex-1">
                      <span translate="no" className="block text-[15px] font-semibold">
                        {d.name} <span className="font-normal text-muted-foreground">· {d.shortName}</span>
                      </span>
                      <span className="block truncate text-xs text-muted-foreground">{d.areas}</span>
                    </span>
                    {active ? <Check className="size-4 shrink-0" /> : null}
                  </button>
                </li>
              );
            })}
            {shown.length === 0 ? (
              <li className="flex flex-col items-center gap-3 px-2 py-6 text-center text-sm text-muted-foreground">
                No DisCo matches “{search}”. Try the state you live in.
                <Button variant="outline" size="sm" onClick={() => setSearch("")}>
                  Clear search
                </Button>
              </li>
            ) : null}
          </ul>
        </div>
      </ResponsiveSheet>
    </div>
  );
}
