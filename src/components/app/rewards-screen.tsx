"use client";

import { useQuery } from "@tanstack/react-query";
import { ArrowUpRight, BadgeCheck, Check, Copy, Gift, Share2, Sparkles, Users } from "lucide-react";
import Link from "next/link";
import { useSyncExternalStore } from "react";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { QIE_APIS } from "@/config/chain";
import { REWARDS } from "@/config/constants";
import { clientEnv } from "@/config/env";
import { useConnection } from "@/hooks/use-connection";
import { useCopy } from "@/hooks/use-copy";
import { useWalletSession } from "@/hooks/use-wallet-session";
import { formatNaira, formatToken } from "@/lib/format";
import { qieSymbol } from "@/lib/network";
import { SignedOutError, rewardsQuery } from "@/lib/query-keys";
import { cn } from "@/lib/utils";
import type { RewardsSummary } from "@/server/rewards";

import { useConnectSheet } from "./connect-sheet";
import { OperatorLogo } from "./pay/operator-logo";
import { SignInCard } from "./sign-in-card";
import { LoadError } from "./load-error";

/**
 * Rewards: QIE back on every delivered bill, the rate your QIE ID earns and how to raise it, and an
 * invite link: the total, then where it comes from, then the upgrade card; the link with Copy and Share, then what
 * each side gets.
 */

const wei = (value: string, digits = 4) => formatToken(BigInt(value), 18, digits);

export function RewardsScreen() {
  const { address, status } = useConnection();
  const { open } = useConnectSheet();
  const session = useWalletSession();
  const summary = useQuery(rewardsQuery(address, session.signedIn));

  return (
    <div data-wide className="space-y-6 pb-4">
      <header className="pt-2">
        <h1 className="font-display text-[2.1rem] font-semibold leading-none tracking-[-0.045em]">Rewards</h1>
        <p className="mt-1 text-muted-foreground">QIE back on every bill that arrives, and on your friends’ bills.</p>
      </header>

      {status !== "connected" ? (
        <section className="space-y-3 rounded-3xl bg-wash p-5">
          <p className="font-semibold">Connect to see your rewards</p>
          <p className="text-sm text-muted-foreground">Every delivered bill pays you QIE back, and friends you invite earn you more.</p>
          <Button onClick={open}>Sign in</Button>
        </section>
      ) : !session.signedIn || summary.error instanceof SignedOutError ? (
        <SignInCard title="Sign in to see your rewards" body="Your rewards and invite link stay private to your wallet." />
      ) : summary.isPending ? (
        <div className="space-y-3">
          <Skeleton className="h-36 w-full rounded-[28px]" />
          <Skeleton className="h-44 w-full rounded-3xl" />
          <Skeleton className="h-44 w-full rounded-3xl" />
        </div>
      ) : summary.data ? (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2 lg:items-start">
          <div className="space-y-5">
            <Earned data={summary.data} />
            <Rate data={summary.data} />
            <p className="px-1 text-xs text-muted-foreground">
              Rewards are paid in {qieSymbol} from Todoku’s rewards wallet once a bill is delivered, never on refunds. Up to{" "}
              {formatNaira(summary.data.caps.perOrder)} per order and {formatNaira(summary.data.caps.perDay)} a day.
            </p>
          </div>
          <div className="space-y-5">
            <Invite data={summary.data} />
            <Recent data={summary.data} />
          </div>
        </div>
      ) : (
        <LoadError onRetry={() => summary.refetch()} retrying={summary.isFetching}>
          Your rewards didn’t load.
        </LoadError>
      )}
    </div>
  );
}

function Earned({ data }: { data: RewardsSummary }) {
  const pending = BigInt(data.pending.wei);
  return (
    <section className="rounded-[30px] bg-mint px-5 py-6">
      <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-foreground/60">QIE back so far</p>
      <p className="amount font-display text-5xl font-semibold tracking-[-0.04em]">
        {wei(data.earned.wei)} <span className="text-2xl text-muted-foreground">{qieSymbol}</span>
      </p>
      <p className="mt-1 text-sm text-muted-foreground">
        ≈ {formatNaira(data.earned.local)}
        {pending > 0n ? (
          <span className="ml-2 inline-flex items-center gap-1 text-success-ink">
            <span className="size-1.5 animate-pulse rounded-full bg-current" /> {wei(data.pending.wei)} on its way
          </span>
        ) : null}
      </p>
    </section>
  );
}

const STEPS = [
  { tier: "default", multiplier: REWARDS.tierMultiplier.default, title: "Every wallet", how: null },
  { tier: "paidId", multiplier: REWARDS.tierMultiplier.paidId, title: "Premium .qie name", how: "Get a premium name" },
  { tier: "verified", multiplier: REWARDS.tierMultiplier.verified, title: "Verified QIE ID", how: "Verify on QIE ID" },
] as const;

function Rate({ data }: { data: RewardsSummary }) {
  const current = STEPS.findIndex((s) => s.tier === data.tier.tier);
  const share = Math.round(REWARDS.cashbackShare * data.tier.multiplier * 100);
  return (
    <section aria-labelledby="rate" className="space-y-4 rounded-[28px] border border-border bg-card p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 id="rate" className="font-semibold">
            Your rate: {data.tier.multiplier}×
          </h2>
          <p className="text-sm text-muted-foreground">
            You get {share}% of what Todoku earns on each bill, back in {qieSymbol}.
          </p>
        </div>
        <Sparkles className="size-5 shrink-0 text-success-ink" />
      </div>
      <ol className="grid grid-cols-3 gap-2">
        {STEPS.map((step, i) => {
          const reached = i <= current;
          return (
            <li
              key={step.tier}
              className={cn(
                "flex flex-col gap-1 rounded-2xl border p-3",
                i === current ? "border-foreground bg-card" : "border-border",
                !reached && "opacity-70",
              )}
            >
              <span className="amount font-display text-2xl font-semibold">{step.multiplier}×</span>
              <span className="text-xs font-medium leading-snug">{step.title}</span>
              {i === current ? (
                <span className="mt-auto inline-flex items-center gap-1 text-[11px] font-semibold text-success-ink">
                  <Check className="size-3" /> You
                </span>
              ) : null}
            </li>
          );
        })}
      </ol>
      {current < STEPS.length - 1 ? (
        <a
          href={QIE_APIS.qieIdApp}
          target="_blank"
          rel="noreferrer"
          className="flex items-center justify-between gap-3 rounded-2xl bg-wash p-3 text-sm transition-colors hover:bg-muted"
        >
          <span className="flex items-center gap-2">
            <BadgeCheck className="size-4 text-success-ink" />
            <span>
              <span className="font-semibold">{STEPS[current + 1].how}</span> to earn {STEPS[current + 1].multiplier}× on every bill.
            </span>
          </span>
          <ArrowUpRight className="size-4 shrink-0" />
        </a>
      ) : null}
    </section>
  );
}

const subscribeNothing = () => () => {};

function Invite({ data }: { data: RewardsSummary }) {
  const { copy: copyText, copied } = useCopy();
  const canShare = useSyncExternalStore(
    subscribeNothing,
    () => "share" in navigator,
    () => false,
  );
  const handle = data.invite.name ?? data.invite.code;
  const link = `${clientEnv.NEXT_PUBLIC_APP_URL.replace(/\/$/, "")}/?ref=${encodeURIComponent(handle)}`;
  const share = Math.round(REWARDS.referralShare * 100);

  const copy = () => copyText(link, "Invite link");

  return (
    <section aria-labelledby="invite" className="space-y-4 rounded-[28px] border border-border bg-card p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 id="invite" className="font-semibold">
            Invite friends, earn {qieSymbol}
          </h2>
          <p className="text-sm text-muted-foreground">
            After a friend’s first bill arrives, you get {share}% of what Todoku earns on their bills for {REWARDS.referralWindowDays} days.
          </p>
        </div>
        <Gift className="size-5 shrink-0 text-success-ink" />
      </div>

      <div className="flex items-center gap-2 rounded-2xl bg-wash p-1.5 pl-4">
        <span className="amount min-w-0 flex-1 truncate text-sm font-medium">{link.replace(/^https?:\/\//, "")}</span>
        <Button size="sm" variant="outline" className="bg-background" onClick={copy}>
          {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
          {copied ? "Copied" : "Copy"}
        </Button>
      </div>
      {canShare ? (
        <Button
          className="w-full"
          onClick={() =>
            navigator
              .share({ title: "Todoku", text: "Pay airtime, data, electricity and TV with QIE. Money back if it doesn’t arrive.", url: link })
              .catch(() => null)
          }
        >
          <Share2 className="size-4" /> Share invite
        </Button>
      ) : null}

      <div className="grid grid-cols-2 gap-2 text-sm">
        <div className="rounded-2xl border border-border p-3">
          <p className="flex items-center gap-1.5 text-muted-foreground">
            <Users className="size-4" /> Friends joined
          </p>
          <p className="amount font-display text-2xl font-semibold">{data.invite.friends}</p>
        </div>
        <div className="rounded-2xl border border-border p-3">
          <p className="text-muted-foreground">Earned from invites</p>
          <p className="amount font-display text-2xl font-semibold">
            {wei(data.invite.earnedWei)} <span className="text-sm text-muted-foreground">{qieSymbol}</span>
          </p>
        </div>
      </div>
      {data.invitedBy ? (
        <p className="text-sm text-muted-foreground">
          Invited by <span className="font-semibold text-foreground">{data.invitedBy}</span>
        </p>
      ) : null}
    </section>
  );
}

const STATUS: Record<string, { label: string; tone: string }> = {
  pending: { label: "On its way", tone: "bg-muted text-muted-foreground" },
  sending: { label: "Sending", tone: "bg-muted text-muted-foreground" },
  sent: { label: "Sent", tone: "bg-success text-success-foreground" },
  skipped: { label: "Daily cap", tone: "bg-muted text-muted-foreground" },
};

function Recent({ data }: { data: RewardsSummary }) {
  if (!data.recent.length) {
    return (
      <section className="space-y-2 rounded-3xl border border-dashed border-border p-5 text-center">
        <p className="font-semibold">No rewards yet</p>
        <p className="text-sm text-muted-foreground">Pay a bill and your QIE back shows up here once it’s delivered.</p>
        <Button asChild variant="outline" size="sm">
          <Link href="/app">Pay a bill</Link>
        </Button>
      </section>
    );
  }
  return (
    <section aria-labelledby="recent" className="space-y-2">
      <h2 id="recent" className="px-1 text-sm font-semibold text-muted-foreground">
        Recent
      </h2>
      <ul className="divide-y divide-border rounded-[28px] border border-border bg-card">
        {data.recent.map((r) => {
          const negative = r.amountWei.startsWith("-");
          const status = STATUS[r.status] ?? STATUS.pending;
          return (
            <li key={r.id} className="flex items-center gap-3 p-3">
              <OperatorLogo name={r.service} logo={r.serviceLogo} className="size-9" />
              <RowLink orderId={r.orderId}>
                <span className="block truncate text-sm font-semibold">
                  {r.kind.startsWith("referral") ? "Invite reward" : r.kind.startsWith("shop") ? "Shop link reward" : "Cashback"}
                  {negative ? " taken back" : ""}
                </span>
                <span className="block truncate text-xs text-muted-foreground">
                  {r.service} · {new Date(r.at).toLocaleDateString("en-NG", { day: "numeric", month: "short" })}
                  {r.note && r.status !== "skipped" ? ` · ${r.note}` : ""}
                </span>
              </RowLink>
              <div className="flex flex-col items-end gap-1">
                <span className={cn("amount text-sm font-semibold", negative && "text-muted-foreground")}>
                  {negative ? "−" : "+"}
                  {wei(r.amountWei.replace("-", ""))} {qieSymbol}
                </span>
                {r.txUrl ? (
                  <a
                    href={r.txUrl}
                    target="_blank"
                    rel="noreferrer"
                    className={cn("hit-44 inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[11px] font-semibold", status.tone)}
                  >
                    {status.label} <ArrowUpRight className="size-3" />
                  </a>
                ) : (
                  <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-semibold", status.tone)}>{status.label}</span>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Your own orders open from the list; a friend's order (an invite reward) stays private to them. */
function RowLink({ orderId, children }: { orderId: string | null; children: React.ReactNode }) {
  if (!orderId) return <div className="min-w-0 flex-1">{children}</div>;
  return (
    <Link href={`/app/orders/${orderId}`} className="min-w-0 flex-1">
      {children}
    </Link>
  );
}
