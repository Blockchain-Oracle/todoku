"use client";

import { useQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import Link from "next/link";
import { erc20Abi, formatUnits } from "viem";
import { useBalance, useReadContract } from "wagmi";

import { useConnection } from "@/hooks/use-connection";
import { Skeleton } from "@/components/ui/skeleton";
import { formatNaira, formatToken } from "@/lib/format";
import { bridgeLink } from "@/lib/bridge";
import { appChain, isTestnet, qieSymbol, qusdcAddress, qusdcSymbol } from "@/lib/network";
import { pricesQuery } from "@/lib/query-keys";
import { cn } from "@/lib/utils";

/** The connected wallet's QIE and QUSDC, valued in naira at the same reference rate quotes use. */

/** Below this much QIE, nudge the payer to get some (a payment's gas plus a little to spend). */
export const LOW_QIE = 1;

export function useBalances() {
  const { address } = useConnection();
  const qie = useBalance({ address, chainId: appChain.id, query: { enabled: Boolean(address) } });
  const qusdc = useReadContract({
    address: qusdcAddress ?? undefined,
    abi: erc20Abi,
    functionName: "balanceOf",
    args: address ? [address] : undefined,
    chainId: appChain.id,
    query: { enabled: Boolean(address && qusdcAddress) },
  });
  const prices = useQuery(pricesQuery());

  const qieAmount = qie.data ? Number(formatUnits(qie.data.value, 18)) : 0;
  const qusdcAmount = typeof qusdc.data === "bigint" ? Number(formatUnits(qusdc.data, 6)) : 0;
  const ngn = prices.data?.ngnPerUsd ?? null;
  const qieUsd = prices.data?.qieUsd ?? null;

  return {
    qieWei: qie.data?.value ?? 0n,
    qusdcMicro: typeof qusdc.data === "bigint" ? qusdc.data : 0n,
    qieNaira: ngn !== null && qieUsd !== null ? qieAmount * qieUsd * ngn : null,
    qusdcNaira: ngn !== null ? qusdcAmount * ngn : null,
    totalNaira: ngn !== null && qieUsd !== null ? (qieAmount * qieUsd + qusdcAmount) * ngn : null,
    qieAmount,
    qieUsd,
    isLoading: qie.isLoading || qusdc.isLoading,
    pricesLoading: prices.isLoading,
    refetch: () => Promise.all([qie.refetch(), qusdc.refetch()]),
  };
}

/**
 * The balance as a card you'd keep in a wallet, in ink: everything the
 * wallet holds in naira at today's rate, then each coin with its own naira value. Get QIE lives on the card, and
 * turns orange when there isn't enough QIE left to pay.
 */
export function BalanceCard() {
  const b = useBalances();
  const low = !b.isLoading && b.qieAmount < LOW_QIE;
  return (
    <section className="relative overflow-hidden rounded-[32px] bg-ink p-5 text-ink-foreground ring-1 ring-white/5 sm:p-6">
      <div className="flex items-center justify-between gap-3">
        <p className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.08em] text-ink-foreground/65">
          <span className="size-1.5 rounded-full bg-live" />
          Your balance
        </p>
        <Link
          href={isTestnet ? "/app/get-qie" : bridgeLink({ to: "QIE" })}
          target={isTestnet ? undefined : "_blank"}
          className={cn(
            "relative inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-semibold transition-colors after:absolute after:-inset-y-2 after:inset-x-0 after:content-['']",
            low ? "bg-live text-white hover:bg-live/90" : "bg-ink-foreground/10 hover:bg-ink-foreground/15",
          )}
        >
          <Plus className="size-3.5" /> Get {qieSymbol}
        </Link>
      </div>
      <div className="mt-4 min-h-14">
        {b.totalNaira === null ? (
          <Skeleton className="h-12 w-56 rounded-xl bg-ink-foreground/10" />
        ) : (
          <p className="amount font-display text-[2.9rem] font-semibold leading-none tracking-[-0.05em] sm:text-[3.5rem]">
            {formatNaira(b.totalNaira)}
          </p>
        )}
      </div>
      <p className="mt-2 text-sm text-ink-foreground/60">
        {low ? `Add a little ${qieSymbol} to pay a bill.` : "In your wallet, at today’s rate."}
      </p>
      <ul className="mt-5 grid grid-cols-2 gap-2">
        <TokenChip
          logo="/logos/qie-mark.png"
          symbol={qieSymbol}
          amount={b.isLoading ? null : formatToken(b.qieWei, 18)}
          naira={b.qieNaira}
        />
        {qusdcAddress ? (
          <TokenChip
            logo="/logos/qusdc.png"
            symbol={qusdcSymbol}
            amount={b.isLoading ? null : formatToken(b.qusdcMicro, 6)}
            naira={b.qusdcNaira}
          />
        ) : null}
      </ul>
    </section>
  );
}

function TokenChip({ logo, symbol, amount, naira }: { logo: string; symbol: string; amount: string | null; naira: number | null }) {
  return (
    <li className="rounded-2xl bg-ink-foreground/[0.07] p-3">
      <span className="flex items-center gap-2">
        {/* eslint-disable-next-line @next/next/no-img-element -- tiny local logo */}
        <img width={24} height={24} decoding="async" src={logo} alt="" className="size-6 rounded-full bg-white object-contain p-0.5" />
        <span className="text-sm font-semibold">{symbol}</span>
      </span>
      <span className="amount mt-2 block truncate font-display text-lg font-semibold tracking-[-0.02em]">
        {amount ?? <Skeleton className="h-5 w-16 bg-ink-foreground/10" />}
      </span>
      <span className="amount block text-xs text-ink-foreground/55">{naira === null ? "—" : formatNaira(naira)}</span>
    </li>
  );
}
