"use client";

import { useQuery } from "@tanstack/react-query";
import { erc20Abi, formatUnits } from "viem";
import { useBalance, useConnection, useReadContract } from "wagmi";

import { Skeleton } from "@/components/ui/skeleton";
import { formatNaira, formatToken } from "@/lib/format";
import { appChain, qieSymbol, qusdcAddress, qusdcSymbol } from "@/lib/network";
import { pricesQuery } from "@/lib/query-keys";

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
    isLoading: qie.isLoading || qusdc.isLoading,
    pricesLoading: prices.isLoading,
    refetch: () => Promise.all([qie.refetch(), qusdc.refetch()]),
  };
}

export function BalanceCard() {
  const b = useBalances();
  return (
    <section className="rounded-[28px] bg-wash p-5">
      <p className="text-sm font-medium text-muted-foreground">Your balance</p>
      <div className="mt-1 min-h-12">
        {b.totalNaira === null ? (
          <Skeleton className="h-11 w-48 rounded-xl" />
        ) : (
          <p className="amount font-display text-[2.75rem] font-extrabold leading-none tracking-tight">
            {formatNaira(b.totalNaira)}
          </p>
        )}
      </div>
      <ul className="mt-5 space-y-3">
        <TokenRow
          logo="/logos/qie-mark.png"
          symbol={qieSymbol}
          amount={b.isLoading ? null : formatToken(b.qieWei, 18)}
          naira={b.qieNaira}
        />
        {qusdcAddress ? (
          <TokenRow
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

function TokenRow({ logo, symbol, amount, naira }: { logo: string; symbol: string; amount: string | null; naira: number | null }) {
  return (
    <li className="flex items-center gap-3">
      {/* eslint-disable-next-line @next/next/no-img-element -- tiny local logo */}
      <img src={logo} alt="" className="size-9 rounded-full bg-background object-contain p-1" />
      <span className="flex-1 font-semibold">{symbol}</span>
      <span className="text-right">
        <span className="amount block font-semibold">{amount ?? <Skeleton className="ml-auto h-4 w-16" />}</span>
        <span className="amount block text-sm text-muted-foreground">{naira === null ? "—" : formatNaira(naira)}</span>
      </span>
    </li>
  );
}
