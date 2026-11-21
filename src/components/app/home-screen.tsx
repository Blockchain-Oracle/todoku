"use client";

import { ArrowRight, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useConnection } from "wagmi";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useReclaimDelay } from "@/hooks/use-reclaim-delay";
import { isTestnet, qieSymbol } from "@/lib/network";

import { BalanceCard, LOW_QIE, useBalances } from "./balances";
import { useConnectSheet } from "./connect-sheet";
import { ServiceGrid } from "./service-grid";

export function HomeScreen() {
  const { status } = useConnection();

  if (status === "reconnecting" || status === "connecting") {
    return (
      <div className="space-y-6">
        <Skeleton className="h-52 w-full rounded-[28px]" />
        <ServiceGrid />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {status === "connected" ? <ConnectedTop /> : <Welcome />}
      <ServiceGrid />
      <PromiseNote />
    </div>
  );
}

function Welcome() {
  const { open } = useConnectSheet();
  return (
    <section className="rounded-[28px] bg-wash px-5 py-7">
      <h1 className="font-display text-[2.5rem] font-extrabold leading-[0.95] tracking-tight">
        Bills, paid
        <br />
        in QIE.
      </h1>
      <p className="mt-3 max-w-sm text-[15px] text-muted-foreground">
        Airtime, data, electricity and TV in Nigeria. If it doesn&apos;t arrive, your money comes back on its own.
      </p>
      <Button size="lg" className="mt-5" onClick={open}>
        Connect wallet
      </Button>
    </section>
  );
}

function ConnectedTop() {
  const b = useBalances();
  const low = !b.isLoading && b.qieAmount < LOW_QIE;
  return (
    <div className="space-y-3">
      <BalanceCard />
      {low ? (
        <Link
          href="/app/get-qie"
          className="flex items-center gap-3 rounded-3xl border border-border bg-card px-4 py-3 transition-colors hover:bg-muted"
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- local logo */}
          <img src="/logos/qie-mark.png" alt="" className="size-9 rounded-full bg-muted p-1" />
          <span className="flex-1">
            <span className="block font-semibold">Get {qieSymbol}</span>
            <span className="block text-sm text-muted-foreground">
              {isTestnet ? "Free test coins to try it out" : "You need a little QIE to pay"}
            </span>
          </span>
          <ArrowRight className="size-4 text-muted-foreground" />
        </Link>
      ) : null}
    </div>
  );
}

/** The promise, said once, plainly, where people decide to pay. */
function PromiseNote() {
  const reclaim = useReclaimDelay();
  return (
    <section className="flex gap-3 rounded-3xl border border-border p-4">
      <ShieldCheck className="mt-0.5 size-5 shrink-0 text-success-ink" />
      <p className="text-sm text-muted-foreground">
        <span className="font-semibold text-foreground">Delivered, or your money back.</span> Your payment waits in an
        escrow contract on QIE. It goes to us only once the airtime, data, token or subscription has arrived. If it
        fails, it comes back to you automatically, and you can always take it back yourself after {reclaim.label}.
      </p>
    </section>
  );
}
