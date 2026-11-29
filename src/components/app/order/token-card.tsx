"use client";

import { useQuery } from "@tanstack/react-query";
import { Check, Copy, EyeOff, KeyRound, RotateCw } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useConnection } from "@/hooks/use-connection";
import { useCopy } from "@/hooks/use-copy";
import { useWalletSession } from "@/hooks/use-wallet-session";
import { groupDigits } from "@/lib/bills";
import { formatNaira } from "@/lib/format";
import { SignedOutError, secretQuery } from "@/lib/query-keys";
import type { OrderView } from "@/server/orders/view";
import type { DeliveryVault } from "@/server/providers/vtpass/outcome";

import { SignInCard } from "../sign-in-card";

/**
 * The token, key-change codes or exam PINs (C6), on a dark card like a wallet's recovery phrase. Bearer secrets: only the wallet that paid sees them, after it
 * signs in. They never go on the public receipt or the share image.
 */
export function TokenCard({ view }: { view: OrderView }) {
  const { address } = useConnection();
  const session = useWalletSession();
  // The person the order belongs to: its owner when a bill address or a free bill paid it, else the payer.
  const isPayer = address?.toLowerCase() === (view.owner ?? view.payer).toLowerCase();
  const vault = useQuery(secretQuery(view.id, address, isPayer && session.signedIn && view.hasToken));

  if (!isPayer || !view.hasToken) return null;
  const what = view.service.kind === "electricity" ? "token" : view.quantity && view.quantity > 1 ? "PINs" : "PIN";

  if (!session.signedIn || vault.error instanceof SignedOutError) {
    return <SignInCard compact title={`See your ${what}`} body={`Sign in with your wallet to show your ${what} here. No fee.`} />;
  }
  if (vault.isPending) return <Skeleton className="h-40 w-full rounded-3xl" />;
  if (vault.isError || !vault.data) {
    return (
      <section className="flex items-center justify-between gap-3 rounded-[28px] border border-border bg-card p-4 text-sm">
        <span>Couldn’t load your {what}.</span>
        <Button variant="outline" size="sm" onClick={() => vault.refetch()}>
          <RotateCw className="size-3.5" /> Try again
        </Button>
      </section>
    );
  }
  return <VaultView view={view} vault={vault.data} />;
}

function VaultView({ view, vault }: { view: OrderView; vault: DeliveryVault }) {
  const electricity = view.service.kind === "electricity";
  const d = view.details;
  return (
    <section
      aria-label={electricity ? "Your token" : "Your PINs"}
      className="space-y-4 rounded-3xl bg-ink p-5 text-ink-foreground animate-in fade-in-0 slide-in-from-bottom-2 duration-500"
    >
      <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide opacity-70">
        <EyeOff className="size-3.5" /> For your eyes only
      </p>

      {vault.kcts.length ? (
        <div className="space-y-2 rounded-2xl bg-white/10 p-3">
          <p className="flex items-center gap-1.5 text-sm font-semibold">
            <KeyRound className="size-4" /> Enter these {vault.kcts.length} codes first, in order
          </p>
          {vault.kcts.map((kct, i) => (
            <SecretRow key={kct} label={`Key change ${i + 1}`} value={groupDigits(kct)} copy={kct} small />
          ))}
        </div>
      ) : null}

      {vault.token ? (
        <SecretRow
          label={electricity ? "Token" : `${view.service.name.split(" ")[0]} PIN`}
          value={groupDigits(vault.token)}
          copy={vault.token.replace(/\s+/g, "")}
        />
      ) : null}

      {vault.pins.length ? (
        <ol className="space-y-3">
          {vault.pins.map((p, i) => (
            <li key={`${p.serial}-${p.pin}`}>
              <SecretRow
                label={`PIN ${i + 1}${p.serial ? ` · Serial ${p.serial}` : ""}`}
                value={groupDigits(p.pin)}
                copy={p.pin}
              />
            </li>
          ))}
        </ol>
      ) : null}

      {vault.resetToken ? <SecretRow label="Reset code" value={groupDigits(vault.resetToken)} copy={vault.resetToken} small /> : null}
      {vault.configureToken ? (
        <SecretRow label="Set-up code" value={groupDigits(vault.configureToken)} copy={vault.configureToken} small />
      ) : null}

      {electricity && d ? (
        <dl className="grid grid-cols-2 gap-x-4 gap-y-2 border-t border-white/15 pt-3 text-sm">
          {d.units ? <Detail label="Units">{d.units}</Detail> : null}
          {d.tokenAmount !== null ? <Detail label="Energy bought">{formatNaira(d.tokenAmount)}</Detail> : null}
          {d.debtAmount ? <Detail label="Debt paid">{formatNaira(d.debtAmount)}</Detail> : null}
          {d.taxAmount ? <Detail label="VAT">{formatNaira(d.taxAmount)}</Detail> : null}
          {d.tariff ? <Detail label="Tariff">{d.tariff}</Detail> : null}
          {d.exchangeReference ? <Detail label="DisCo reference">{d.exchangeReference}</Detail> : null}
        </dl>
      ) : null}

      <p className="text-xs opacity-70">
        {electricity
          ? "Type it into your meter’s keypad. It works on this meter only, and once."
          : "Each PIN works once. Keep this page private."}
      </p>
    </section>
  );
}

function SecretRow({ label, value, copy, small = false }: { label: string; value: string; copy: string; small?: boolean }) {
  const { copy: copyText, copied } = useCopy();
  return (
    <div className="flex items-end justify-between gap-3">
      <div className="min-w-0">
        <p className="text-xs opacity-70">{label}</p>
        <p translate="no" className={small ? "amount break-all font-mono text-lg font-semibold" : "amount break-words font-mono text-2xl font-bold tracking-wide sm:text-3xl"}>
          {value}
        </p>
      </div>
      <button
        type="button"
        onClick={() => copyText(copy, label)}
        aria-label={copied ? `${label} copied` : `Copy ${label}`}
        className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full bg-white/15 px-3.5 text-sm font-semibold transition-colors hover:bg-white/25"
      >
        {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
        {copied ? "Copied" : "Copy"}
      </button>
    </div>
  );
}

function Detail({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs opacity-70">{label}</dt>
      <dd className="truncate font-medium">{children}</dd>
    </div>
  );
}
