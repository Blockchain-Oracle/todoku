"use client";

import { useState } from "react";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bookmark, BookmarkCheck, BookmarkPlus, Loader2, Trash2 } from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { FormError } from "@/components/ui/form-error";
import { useConnection } from "@/hooks/use-connection";
import { useWalletSession } from "@/hooks/use-wallet-session";
import { formatNgPhone } from "@/lib/phone";
import { beneficiariesQuery, savedForOrderQuery } from "@/lib/query-keys";
import { cn } from "@/lib/utils";
import type { Beneficiary } from "@/server/beneficiaries";

import { EmptyState } from "./empty-state";
import { OperatorLogo } from "./pay/operator-logo";
import { SignInCard } from "./sign-in-card";

/**
 * Saved recipients (C7): numbers, meters and smartcards saved from a
 * finished order, shown with the network or biller logo instead of a photo. A tap starts a new payment with it.
 */

const PAY_PATH: Record<Beneficiary["kind"], string> = {
  phone: "/app/pay/airtime",
  meter: "/app/pay/electricity",
  smartcard: "/app/pay/tv",
};

export function payHrefFor(b: Pick<Beneficiary, "id" | "kind">): string {
  return `${PAY_PATH[b.kind]}?saved=${b.id}`;
}

/** The signed-in wallet's saved recipients (empty while signed out). */
export function useSavedRecipients() {
  const { address } = useConnection();
  const session = useWalletSession();
  return useQuery({ ...beneficiariesQuery(address), enabled: Boolean(address) && session.signedIn });
}

/** Home: a row of saved recipients, one tap to pay again. Hidden when there are none. */
export function SavedRow() {
  const saved = useSavedRecipients();
  if (!saved.data?.length) return null;
  return (
    <section aria-label="Saved" className="space-y-2">
      <div className="flex items-center justify-between px-1">
        <h2 className="font-mono text-[11px] uppercase tracking-[0.08em] text-muted-foreground">Saved</h2>
        <Link href="/app/account?tab=saved" className="hit-44 text-sm font-semibold text-muted-foreground hover:text-foreground">
          Edit
        </Link>
      </div>
      <ul className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
        {saved.data.map((b) => (
          <li key={b.id} className="shrink-0">
            <Link
              href={payHrefFor(b)}
              className="flex w-24 flex-col items-center gap-1.5 rounded-[22px] border border-border bg-card px-2 py-3 text-center transition-colors hover:bg-muted"
            >
              <OperatorLogo name={b.service.shortName} logo={b.service.logo} className="size-10" />
              <span className="w-full truncate text-xs font-semibold">{b.label}</span>
              <span className="amount text-[11px] text-muted-foreground">•••• {b.last4}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Pay screen: saved numbers as chips under the number field. */
export function SavedPhoneChips({ onPick, active }: { onPick: (b: Beneficiary) => void; active: string }) {
  return <SavedChips kind="phone" onPick={onPick} active={active} />;
}

/** Saved numbers, meters or smartcards as one-tap chips on a pay screen. Hidden when there are none. */
export function SavedChips({
  kind,
  onPick,
  active,
}: {
  kind: Beneficiary["kind"];
  onPick: (b: Beneficiary) => void;
  active: string;
}) {
  const saved = useSavedRecipients();
  const rows = saved.data?.filter((b) => b.kind === kind) ?? [];
  if (!rows.length) return null;
  return (
    <div className="space-y-2">
      <p className="text-sm font-semibold text-muted-foreground">Saved</p>
      <div className="flex flex-wrap gap-2">
        {rows.map((b) => (
          <button
            key={b.id}
            type="button"
            onClick={() => onPick(b)}
            className={cn(
              "flex min-h-11 items-center gap-2 rounded-full border py-1 pl-1.5 pr-3.5 text-sm font-semibold transition-colors",
              active === b.recipient ? "border-foreground bg-card" : "border-border hover:bg-muted",
            )}
          >
            <OperatorLogo name={b.service.shortName} logo={b.service.logo} className="size-6" />
            {b.label}
            <span className="amount font-normal text-muted-foreground">{b.last4}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

/** Account: the full list, with remove. */
export function SavedManager() {
  const { address } = useConnection();
  const session = useWalletSession();
  const saved = useSavedRecipients();
  const queryClient = useQueryClient();
  const remove = useMutation({
    mutationFn: async (id: string) => {
      const response = await fetch(`/api/beneficiaries/${id}`, { method: "DELETE" });
      if (!response.ok && response.status !== 404) throw new Error("Couldn’t remove it. Try again.");
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["beneficiaries"] }),
  });
  const [confirming, setConfirming] = useState<string | null>(null);

  if (!address) return null;
  if (!session.signedIn) {
    return <SignInCard compact title="Saved numbers" body="Sign in to see the numbers and meters you saved." />;
  }

  return (
    <section id="saved" className="scroll-mt-24 rounded-[28px] border border-border bg-card p-5">
      <h2 className="font-semibold">Saved numbers</h2>
      {saved.isPending ? (
        <Skeleton className="mt-3 h-14 w-full rounded-2xl" />
      ) : !saved.data?.length ? (
        <EmptyState
          framed={false}
          className="-mx-5 -mb-5 mt-1"
          icon={Bookmark}
          title="No saved numbers yet"
          body="When a bill arrives, tap Save on its receipt. That number, meter or card is then one tap away."
          action={
            <Button asChild size="sm">
              <Link href="/app/pay">Pay a bill</Link>
            </Button>
          }
        />
      ) : (
        <ul className="mt-2 divide-y divide-border">
          {saved.data.map((b) => (
            <li key={b.id} className="flex items-center gap-3 py-2.5">
              <OperatorLogo name={b.service.shortName} logo={b.service.logo} className="size-10" />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold">{b.label}</span>
                <span className="amount block truncate text-sm text-muted-foreground">
                  {b.kind === "phone" ? formatNgPhone(b.recipient) : b.recipient} · {b.service.shortName}
                </span>
              </span>
              {confirming === b.id ? (
                // Two taps to remove: the second names what goes, so a slip on the bin costs nothing.
                <span className="flex shrink-0 items-center gap-1.5" role="group" aria-label={`Remove ${b.label}?`}>
                  <Button
                    variant="destructive"
                    size="sm"
                    loading={remove.isPending && remove.variables === b.id}
                    onClick={() => remove.mutate(b.id, { onSuccess: () => setConfirming(null) })}
                  >
                    Remove
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => setConfirming(null)}>
                    Keep
                  </Button>
                </span>
              ) : (
                <Button variant="ghost" size="icon" aria-label={`Remove ${b.label}`} onClick={() => setConfirming(b.id)}>
                  <Trash2 className="size-4" />
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {remove.error ? <FormError className="mt-2">{remove.error.message}</FormError> : null}
    </section>
  );
}

/**
 * Order page: "Save number" (or meter, or card) for the wallet that paid, once the order is finished. Signs in
 * first if needed.
 */
export function SaveRecipientButton({ orderId, noun = "number" }: { orderId: string; noun?: "number" | "meter" | "card" }) {
  const session = useWalletSession();
  const queryClient = useQueryClient();
  const saved = useQuery(savedForOrderQuery(orderId, session.signedIn));
  const save = useMutation({
    mutationFn: async () => {
      if (!session.signedIn && !(await session.signIn())) return false;
      const response = await fetch("/api/beneficiaries", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ orderId }),
      });
      if (!response.ok) {
        const json = (await response.json().catch(() => null)) as { error?: { message?: string } } | null;
        throw new Error(json?.error?.message ?? "Couldn’t save it. Try again.");
      }
      return true;
    },
    onSuccess: (done) => {
      if (done) void queryClient.invalidateQueries({ queryKey: ["beneficiaries"] });
    },
  });

  const isSaved = saved.data === true || save.data === true;
  return (
    <div>
      <Button
        variant="ghost"
        className="w-full"
        disabled={isSaved || save.isPending || session.pending}
        onClick={() => save.mutate()}
      >
        {save.isPending || session.pending ? (
          <Loader2 className="size-4 animate-spin" />
        ) : isSaved ? (
          <BookmarkCheck className="size-4" />
        ) : (
          <BookmarkPlus className="size-4" />
        )}
        {isSaved ? "Saved for next time" : session.pending ? "Confirm in wallet…" : `Save ${noun}`}
      </Button>
      {save.error ? <FormError className="mt-1 text-center">{save.error.message}</FormError> : null}
    </div>
  );
}
