"use client";

/* eslint-disable @next/next/no-img-element -- local logos */
import { useQuery } from "@tanstack/react-query";
import { ArrowUpRight, Gift, Plus } from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useConnection } from "@/hooks/use-connection";
import { useNow } from "@/hooks/use-now";
import { useWalletSession } from "@/hooks/use-wallet-session";
import { formatNaira } from "@/lib/format";
import { dropsQuery } from "@/lib/query-keys";
import { cn } from "@/lib/utils";

import { useConnectSheet } from "../connect-sheet";
import { GiftsLayout } from "../gifts-tabs";
import { SignInCard } from "../sign-in-card";
import { NETWORK_LOGO, dropWhat, endsIn } from "./drop-parts";
import { LoadError } from "../load-error";

/** Your drops: each with how many claimed, what's left and when it ends; and the way to start one. */

const STATUS: Record<string, { label: string; className: string }> = {
  funding: { label: "Not funded", className: "bg-warning text-warning-foreground" },
  live: { label: "Live", className: "bg-success text-success-foreground" },
  ended: { label: "Ended", className: "bg-muted text-muted-foreground" },
  lapsed: { label: "Never funded", className: "bg-muted text-muted-foreground" },
};

export function DropsScreen() {
  const { address, status } = useConnection();
  const { open } = useConnectSheet();
  const session = useWalletSession();
  const drops = useQuery(dropsQuery(address, session.signedIn));
  const now = useNow(60_000);

  return (
    <GiftsLayout active="gifts">
      <header className="flex items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-[2.1rem] font-semibold leading-none tracking-[-0.045em]">Group gifts</h1>
          <p className="mt-1.5 text-sm text-muted-foreground">Airtime or data for a group, claimed with a signature.</p>
        </div>
        <Button asChild>
          <Link href="/app/drops/new">
            <Plus className="size-4" /> New drop
          </Link>
        </Button>
      </header>

      {status !== "connected" ? (
        <Empty>
          <Button onClick={open}>Sign in</Button>
        </Empty>
      ) : !session.loading && !session.signedIn ? (
        <SignInCard title="Sign in to see your drops" body="Your drops and who claimed stay private to your wallet." />
      ) : drops.isError ? (
        <LoadError onRetry={() => drops.refetch()} retrying={drops.isFetching}>
          Your drops didn’t load.
        </LoadError>
      ) : drops.isPending ? (
        <div className="space-y-3">
          <Skeleton className="h-28 w-full rounded-[26px]" />
          <Skeleton className="h-28 w-full rounded-[26px]" />
        </div>
      ) : !drops.data?.drops.length ? (
        <Empty>
          <Button asChild size="lg">
            <Link href="/app/drops/new">Start your first drop</Link>
          </Button>
        </Empty>
      ) : (
        <ul className="space-y-3">
          {drops.data.drops.map((d) => {
            const s = STATUS[d.status] ?? STATUS.ended;
            const pct = d.claims ? Math.min(100, (d.claimed / d.claims) * 100) : 0;
            return (
              <li key={d.id}>
                <Link
                  href={`/app/drops/${d.id}`}
                  className="group block rounded-[26px] border border-border bg-card p-4 transition-colors hover:bg-muted"
                >
                  <div className="flex items-start gap-3">
                    <span className="flex -space-x-1.5 pt-0.5">
                      {(d.network ? [d.network] : ["mtn", "airtel", "glo"]).map((n) => (
                        <img
                          width={32}
                          height={32}
                          decoding="async"
                          key={n}
                          src={NETWORK_LOGO[n]}
                          alt=""
                          className="size-8 rounded-full ring-2 ring-card"
                        />
                      ))}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold">{d.title}</p>
                      <p className="truncate text-sm text-muted-foreground">
                        {formatNaira(d.perClaimLocal)} {dropWhat({ kind: d.kind, network: d.network, planName: null })} each
                      </p>
                    </div>
                    <span className={cn("rounded-full px-2 py-0.5 text-xs font-semibold", s.className)}>{s.label}</span>
                  </div>
                  <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-muted">
                    <div className="h-full rounded-full bg-live" style={{ width: `${pct}%` }} />
                  </div>
                  <div className="mt-2 flex items-center justify-between text-xs text-muted-foreground">
                    <span>
                      {d.claimed} of {d.claims} claimed
                    </span>
                    <span className="inline-flex items-center gap-1">
                      {d.status === "live" ? endsIn(d.endsAt, now) : ""}
                      <ArrowUpRight className="size-3.5 opacity-50 transition-opacity group-hover:opacity-100" />
                    </span>
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </GiftsLayout>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return (
    <section className="flex flex-col items-center gap-4 rounded-[30px] bg-blush px-6 py-10 text-center">
      <span className="grid size-14 place-items-center rounded-full bg-background">
        <Gift className="size-6 text-live" />
      </span>
      <div className="space-y-1.5">
        <p className="font-display text-xl font-semibold tracking-[-0.03em]">Gift airtime to a whole group</p>
        <p className="mx-auto max-w-sm text-sm text-muted-foreground">
          Fund it once in QIE. Share one link. Each person claims with their own number, and what nobody claims comes back to you.
        </p>
      </div>
      {children}
    </section>
  );
}
