"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDownLeft, ArrowUpRight, RefreshCw, Zap } from "lucide-react";
import Link from "next/link";
import { encodeFunctionData, parseAbi } from "viem";

import { Button } from "@/components/ui/button";
import { FormError } from "@/components/ui/form-error";
import { Skeleton } from "@/components/ui/skeleton";
import { useConnection } from "@/hooks/use-connection";
import { useTxFlow } from "@/hooks/use-tx-flow";
import { bridgeLink } from "@/lib/bridge";
import { formatNaira, formatToken } from "@/lib/format";
import type { Holding } from "@/server/wallet/holdings";

import { useShell } from "./app-shell";
import { SignInCard } from "./sign-in-card";
import { walletQuery } from "./wallet-queries";

/**
 * Wallet (S2): everything you hold on QIE, valued in naira, and what each can do. QIE and QUSDC pay bills; WQIE
 * unwraps into QIE in one step; coins QIE's bridge minted for other chains swap to QIE first (rule 4). Receive and
 * every way QIE gets here sit at the top, because "I don't even know my address" is the first question.
 */

const EXCHANGES = [
  { name: "LBank", logo: "/exchanges/lbank.png", url: "https://www.lbank.com/trade/qie_usdt", note: "Withdraw on the QIE network" },
  { name: "XT.COM", logo: "/exchanges/xt.png", url: "https://www.xt.com/en/trade/qie_usdt", note: "Withdraw on the QIE network (min 62.5 QIE)" },
  { name: "MEXC", logo: "/exchanges/mexc.png", url: "https://www.mexc.com/exchange/QIE_USDT", note: "Check the withdrawal network says QIE" },
  { name: "BingX", logo: "/exchanges/bingx.png", url: "https://bingx.com/en/spot/QIEUSDT", note: "Check the withdrawal network says QIE" },
];

const WQIE_WITHDRAW = parseAbi(["function withdraw(uint256 wad)"]);

export function WalletScreen() {
  const { address } = useConnection();
  const { openReceive } = useShell();
  const wallet = useQuery({ ...walletQuery(address), enabled: Boolean(address) });

  if (!address) {
    return (
      <div className="space-y-4 pb-4">
        <h1 className="font-display text-3xl font-semibold tracking-[-0.04em]">Wallet</h1>
        <SignInCard title="Sign in to see your wallet" body="Your QIE address, what you hold, and every way to add more." />
      </div>
    );
  }

  const data = wallet.data;
  const held = (data?.tokens ?? []).filter((t) => t.balance !== null && BigInt(t.balance) > 0n);
  const empty = data !== undefined && held.length === 0;

  return (
    <div className="space-y-5 pb-4" data-wide>
      <section className="rounded-[28px] bg-ink p-6 text-ink-foreground">
        <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-ink-foreground/60">Total on QIE</p>
        <p className="amount mt-2 font-display text-5xl font-semibold tracking-[-0.05em]">
          {data?.totalNgn != null ? formatNaira(data.totalNgn) : wallet.isPending ? "…" : "—"}
        </p>
        <p className="amount mt-1 text-sm text-ink-foreground/60">{data?.totalUsd != null ? `≈ $${data.totalUsd.toFixed(2)}` : " "}</p>
        <div className="mt-5 flex flex-wrap gap-2">
          <Button variant="secondary" onClick={openReceive}>
            <ArrowDownLeft className="size-4" /> Receive
          </Button>
          <Button asChild variant="secondary">
            <a href={bridgeLink({ to: "QIE", recipient: address })} target="_blank" rel="noreferrer">
              <ArrowUpRight className="size-4" /> From another chain
            </a>
          </Button>
          <Button asChild variant="secondary">
            <Link href="/app/pay">
              <Zap className="size-4" /> Pay a bill
            </Link>
          </Button>
        </div>
      </section>

      <section className="space-y-2">
        <div className="flex items-center justify-between px-1">
          <h2 className="font-semibold">What you hold</h2>
          <button type="button" onClick={() => void wallet.refetch()} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
            <RefreshCw className={wallet.isFetching ? "size-3.5 animate-spin" : "size-3.5"} /> Refresh
          </button>
        </div>
        {wallet.isPending ? (
          <Skeleton className="h-40 rounded-3xl" />
        ) : wallet.isError ? (
          <FormError>Couldn’t read your balances. Try Refresh.</FormError>
        ) : empty ? (
          <div className="rounded-3xl bg-wash p-5 text-sm">
            <p className="font-semibold">Nothing here yet</p>
            <p className="text-muted-foreground">Receive QIE from a friend, bring it from another chain, or withdraw it from an exchange below.</p>
          </div>
        ) : (
          <ul className="divide-y divide-border overflow-hidden rounded-3xl border border-border bg-card">
            {held.map((t) => (
              <HoldingRow key={t.symbol} holding={t} address={address} />
            ))}
          </ul>
        )}
      </section>

      <section id="exchanges" className="space-y-2">
        <h2 className="px-1 font-semibold">From an exchange</h2>
        <ul className="grid gap-2 sm:grid-cols-2">
          {EXCHANGES.map((x) => (
            <li key={x.name}>
              <a href={x.url} target="_blank" rel="noreferrer" className="flex items-center gap-3 rounded-2xl border border-border bg-card p-3 hover:bg-wash">
                {/* eslint-disable-next-line @next/next/no-img-element -- local exchange marks */}
                <img src={x.logo} alt="" width={36} height={36} className="size-9 rounded-full bg-white object-contain" />
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">{x.name}</span>
                  <span className="block truncate text-xs text-muted-foreground">{x.note}</span>
                </span>
                <ArrowUpRight className="size-4 text-muted-foreground" />
              </a>
            </li>
          ))}
        </ul>
        <p className="px-1 text-xs text-muted-foreground">Withdraw to your address above. Choose the QIE network, not BEP-20 or ERC-20.</p>
      </section>
    </div>
  );
}

function HoldingRow({ holding, address }: { holding: Holding; address: string }) {
  const queryClient = useQueryClient();
  const tx = useTxFlow();
  const amount = holding.balance ? BigInt(holding.balance) : 0n;
  const unwrap = async () => {
    if (!holding.address) return;
    const hash = await tx.send({
      to: holding.address as `0x${string}`,
      data: encodeFunctionData({ abi: WQIE_WITHDRAW, functionName: "withdraw", args: [amount] }),
    });
    if (hash) await queryClient.invalidateQueries({ queryKey: ["wallet"] });
  };
  return (
    <li className="flex items-center gap-3 px-4 py-3">
      {/* eslint-disable-next-line @next/next/no-img-element -- token marks (local or the bridge's sources) */}
      <img src={holding.logo} alt="" width={36} height={36} className="size-9 shrink-0 rounded-full bg-white object-contain" />
      <div className="min-w-0 flex-1">
        <p className="font-semibold">{holding.symbol}</p>
        <p className="truncate text-xs text-muted-foreground">
          {holding.use === "pays" ? "Pays bills" : holding.use === "unwrap" ? "Unwrap to QIE to pay" : "Swap to QIE to pay"}
        </p>
      </div>
      <div className="text-right">
        <p className="amount font-semibold">{formatToken(amount, holding.decimals, 4)}</p>
        <p className="amount text-xs text-muted-foreground">{holding.ngn != null ? formatNaira(holding.ngn) : "—"}</p>
      </div>
      {holding.use === "unwrap" ? (
        <Button size="sm" variant="outline" onClick={unwrap} loading={tx.step === "wallet" || tx.step === "confirming"}>
          Unwrap
        </Button>
      ) : holding.use === "swap" ? (
        <Button asChild size="sm" variant="outline">
          <a href={bridgeLink({ to: "QIE", recipient: address })} target="_blank" rel="noreferrer">
            Swap
          </a>
        </Button>
      ) : null}
      {tx.error ? <span className="sr-only">{tx.error}</span> : null}
    </li>
  );
}
