"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Gift } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { FormError } from "@/components/ui/form-error";
import { useWalletSession } from "@/hooks/use-wallet-session";
import { formatNaira } from "@/lib/format";

import { useConnectSheet } from "./connect-sheet";
import { trialQuery } from "./wallet-queries";

/**
 * Your first bill is on us (S3): one tap, no QIE needed. Todoku's welcome wallet pays ₦100 of airtime into the escrow
 * on QIE mainnet for you; you own the order and watch it delivered, with both transactions on the receipt.
 */

const DEVICE_KEY = "todoku:device";

function deviceId(): string | undefined {
  try {
    let id = localStorage.getItem(DEVICE_KEY);
    if (!id) {
      id = crypto.randomUUID().replaceAll("-", "");
      localStorage.setItem(DEVICE_KEY, id);
    }
    return id;
  } catch {
    return undefined;
  }
}

export function TrialCard({ compact = false }: { compact?: boolean }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const session = useWalletSession();
  const { open } = useConnectSheet();
  const trial = useQuery(trialQuery());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const t = trial.data;
  if (!t || !t.open) return null;
  const amount = formatNaira(t.amountLocal);
  const where = t.demoLine ? `the Todoku ${t.testMode ? "test" : "demo"} line (${t.demoLine.network} •••• ${t.demoLine.last4})` : "the demo line";

  const start = async () => {
    setError(null);
    setBusy(true);
    try {
      const response = await fetch("/api/trial", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ deviceId: deviceId() }),
      });
      const data = (await response.json().catch(() => null)) as { orderId?: string; error?: { message?: string } } | null;
      if (!response.ok || !data?.orderId) throw new Error(data?.error?.message ?? "Couldn’t send it. Try again.");
      await queryClient.invalidateQueries({ queryKey: ["trial"] });
      router.push(`/app/orders/${data.orderId}`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (t.used && t.orderId) {
    return compact ? null : (
      <section className="flex items-center gap-3 rounded-3xl bg-wash p-4 text-sm">
        <Gift className="size-5 shrink-0" />
        <p className="flex-1">Your free bill is used.</p>
        <Button asChild size="sm" variant="outline" className="bg-background">
          <Link href={`/app/orders/${t.orderId}`}>See it</Link>
        </Button>
      </section>
    );
  }

  return (
    <section className="relative flex flex-col gap-4 overflow-hidden rounded-[28px] bg-ink p-5 text-ink-foreground sm:flex-row sm:items-center sm:justify-between sm:p-6">
      <div aria-hidden className="pointer-events-none absolute -left-16 -top-24 size-64 rounded-full bg-live/25 blur-[80px]" />
      <div className="relative flex items-start gap-3">
        <span className="grid size-11 shrink-0 place-items-center rounded-full bg-live text-white">
          <Gift className="size-5" />
        </span>
        <div className="min-w-0">
          <p className="font-display text-xl font-semibold tracking-[-0.03em]">Your first bill is on us</p>
          <p className="text-sm text-ink-foreground/70">
            {amount} of airtime to {where}, paid into the escrow on QIE for you. No QIE needed.
          </p>
        </div>
      </div>
      <Button
        size="lg"
        variant="secondary"
        className="relative w-full shrink-0 sm:w-auto"
        loading={busy}
        onClick={() => (session.signedIn ? void start() : open(() => void start()))}
      >
        {session.signedIn ? `Send my free ${amount}` : "Create an account, get it free"} <ArrowRight className="size-4" />
      </Button>
      {error ? <FormError className="text-ink-foreground">{error}</FormError> : null}
    </section>
  );
}
