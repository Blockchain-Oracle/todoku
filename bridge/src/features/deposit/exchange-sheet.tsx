"use client";

import { useQuery } from "@tanstack/react-query";
import { ArrowUpRight, Check, Copy } from "lucide-react";
import { useEffect, useRef } from "react";
import { toast } from "sonner";
import { formatUnits } from "viem";

import { ResponsiveSheet } from "@/components/ui/responsive-sheet";
import { EXCHANGES } from "@/config/exchanges";
import { QIE_CHAIN_ID } from "@/config/qie";
import { readClient } from "@/features/balances/clients";
import { useCopy } from "@/hooks/use-copy";
import { celebrate } from "@/lib/feedback";
import { formatAmount } from "@/lib/format";

/**
 * "Have QIE on an exchange?" (revamp A8): withdraw it on the QIE network straight to your own address, and the card
 * watches it arrive. Native QIE comes with its own gas, in one step, with no bridge at all.
 */
export function ExchangeSheet({ open, onOpenChange, address }: { open: boolean; onOpenChange: (open: boolean) => void; address: `0x${string}` }) {
  const { copy, copied } = useCopy();
  // Watch the QIE balance while the sheet is open; an increase is the withdrawal arriving.
  const balance = useQuery({
    queryKey: ["qie-balance-watch", address],
    queryFn: () => readClient(QIE_CHAIN_ID).getBalance({ address }),
    enabled: open,
    refetchInterval: open ? 6_000 : false,
  });
  const start = useRef<bigint | null>(null);
  useEffect(() => {
    if (!open) {
      start.current = null;
      return;
    }
    if (balance.data === undefined) return;
    if (start.current === null) start.current = balance.data;
    else if (balance.data > start.current) {
      const arrived = balance.data - start.current;
      start.current = balance.data;
      toast.success(`${formatAmount(Number(formatUnits(arrived, 18)))} QIE arrived on QIE`);
      celebrate("success");
    }
  }, [open, balance.data]);

  return (
    <ResponsiveSheet open={open} onOpenChange={onOpenChange} title="Withdraw QIE from an exchange">
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-2 rounded-[22px] bg-secondary/60 p-4">
          <span className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">Your address on QIE</span>
          <span className="break-all font-mono text-sm">{address}</span>
          <button type="button" onClick={() => copy(address, "Address")} className="inline-flex h-9 w-fit items-center gap-1.5 rounded-full bg-card px-3 text-sm font-semibold ring-1 ring-border hover:bg-secondary">
            {copied ? <Check aria-hidden className="size-4" /> : <Copy aria-hidden className="size-4" />}
            {copied ? "Copied" : "Copy address"}
          </button>
        </div>

        <ul className="flex flex-col gap-1.5">
          {EXCHANGES.map((x) => (
            <li key={x.id}>
              <a href={x.url} target="_blank" rel="noreferrer" className="flex items-center gap-3 rounded-2xl px-2 py-2.5 hover:bg-secondary">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={x.logo} alt="" width={32} height={32} className="size-8 rounded-lg" />
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">{x.name}</span>
                  <span className="block text-sm text-muted-foreground">
                    {x.network
                      ? `Network ${x.network.name} · fee ${x.network.feeQie} QIE · min ${x.network.minQie} QIE${x.network.minutes ? ` · about ${x.network.minutes} min` : ""}`
                      : "Network not verified: withdraw only if it says QIE"}
                  </span>
                </span>
                <ArrowUpRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
              </a>
            </li>
          ))}
        </ul>

        <p className="flex items-center gap-2 px-1 text-sm text-muted-foreground">
          <span aria-hidden className="size-2 animate-pulse rounded-full bg-live" />
          Watching for QIE at your address · {balance.data !== undefined ? `${formatAmount(Number(formatUnits(balance.data, 18)))} QIE now` : "reading…"}
        </p>
      </div>
    </ResponsiveSheet>
  );
}
