"use client";

/* eslint-disable @next/next/no-img-element -- local logos */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Check, Loader2, PenLine, RotateCcw, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { useSignTypedData, useSwitchChain } from "wagmi";

import { Button } from "@/components/ui/button";
import { FormError } from "@/components/ui/form-error";
import { DROP_CLAIM_TYPES } from "@/config/constants";
import { type NgNetwork, ngNetworkForPhone } from "@/config/services";
import { useConnection } from "@/hooks/use-connection";
import { useNow } from "@/hooks/use-now";
import { appChain } from "@/lib/network";
import { formatNgPhone, normalizeNgPhone } from "@/lib/phone";
import { dropClaimQuery, dropQuery } from "@/lib/query-keys";
import { cn } from "@/lib/utils";
import { radioKeys } from "@/lib/radio-keys";
import type { DropPublic } from "@/server/drops";

import { useConnectSheet } from "../connect-sheet";
import { DropTicket, NETWORK_LOGO, NETWORK_NAME } from "./drop-parts";

/**
 * Claim a drop: the gift card, then your number and one signature. Signing costs nothing and moves nothing;
 * it proves this wallet asked for airtime on this number. The order then runs like any other: held on QIE,
 * delivered, released, or back into the pot so you can try again.
 */

const NETWORKS: NgNetwork[] = ["mtn", "airtel", "glo", "9mobile"];
const DONE = new Set(["released", "delivered", "refunded", "expired", "reclaimed", "delivered_after_refund"]);

/**
 * The claim's public receipt, kept on this device when the claim is made: the server never hands claim ids to
 * someone who only knows the wallet address.
 */
function receiptKey(dropId: string, wallet: string) {
  return `todoku:drop:${dropId}:${wallet.toLowerCase()}`;
}

function remembered(dropId: string, wallet: string): string | null {
  try {
    return localStorage.getItem(receiptKey(dropId, wallet));
  } catch {
    return null;
  }
}

export function DropClaim({ initial, funder }: { initial: DropPublic; funder: string }) {
  const now = useNow(30_000);
  const { address, status } = useConnection();
  const drop = useQuery({ ...dropQuery(initial.id), initialData: { drop: initial, detail: null } }).data?.drop ?? initial;
  const claim = useQuery({ ...dropClaimQuery(drop.id, address), refetchInterval: (q) => (q.state.data?.claim && !DONE.has(q.state.data.claim.status) ? 2_000 : false) });
  const mine = address?.toLowerCase() === drop.funder;

  return (
    <div className="space-y-5 pb-6 pt-2">
      <DropTicket drop={drop} funder={funder} now={now} />
      {mine ? (
        <Note>
          This is your drop.{" "}
          <Link href={`/app/drops/${drop.id}`} className="font-semibold text-foreground underline-offset-4 hover:underline">
            See who claimed
          </Link>
        </Note>
      ) : claim.data?.claim ? (
        <ClaimStatus status={claim.data.claim.status} receipt={address ? remembered(drop.id, address) : null} />
      ) : drop.status !== "live" ? (
        <Note>{drop.status === "funding" ? "This drop isn’t funded yet. Check back soon." : "This drop has ended. What was left went back to the sender."}</Note>
      ) : drop.claimed >= drop.claims ? (
        <Note>Every claim has been taken.</Note>
      ) : status !== "connected" ? (
        <ConnectFirst />
      ) : (
        <ClaimForm drop={drop} wallet={address!} />
      )}
      <p className="flex items-start gap-2 px-1 text-sm text-muted-foreground">
        <ShieldCheck className="mt-0.5 size-4 shrink-0 text-success-ink" />
        The money sits in an escrow on QIE. Your claim is paid out of it only when the airtime arrives; if it fails, it
        goes back into the drop so you can try again.
      </p>
    </div>
  );
}

function Note({ children }: { children: React.ReactNode }) {
  return <section className="rounded-[24px] border border-border bg-card p-4 text-sm text-muted-foreground">{children}</section>;
}

function ConnectFirst() {
  const { open } = useConnectSheet();
  return (
    <section className="space-y-3 rounded-[28px] border border-border bg-card p-5">
      <p className="font-display text-xl font-semibold tracking-[-0.03em]">Claim it with your wallet</p>
      <p className="text-sm text-muted-foreground">
        Connect a QIE wallet, enter your number and sign once. No gas, and nothing leaves your wallet.
      </p>
      <Button size="lg" className="w-full" onClick={open}>
        Sign in
      </Button>
      <p className="text-center text-xs text-muted-foreground">
        No wallet yet?{" "}
        <a href="https://www.qie.digital/wallet" target="_blank" rel="noreferrer" className="font-semibold text-foreground underline-offset-4 hover:underline">
          Get QIE Wallet
        </a>
      </p>
    </section>
  );
}

function ClaimForm({ drop, wallet }: { drop: DropPublic; wallet: string }) {
  const queryClient = useQueryClient();
  const { signTypedDataAsync } = useSignTypedData();
  const { switchChainAsync } = useSwitchChain();
  const { chainId } = useConnection();
  const [phone, setPhone] = useState("");
  const [picked, setPicked] = useState<NgNetwork | null>(null);
  const [step, setStep] = useState<"idle" | "sign" | "send">("idle");
  const [error, setError] = useState<string | null>(null);

  const detected = ngNetworkForPhone(phone);
  const network = drop.network ?? picked ?? detected;
  const mismatch = Boolean(drop.network && detected && detected !== drop.network && picked !== drop.network);
  const complete = phone.length >= 11;

  const claim = async () => {
    setError(null);
    try {
      setStep("sign");
      // Wallets refuse to sign a message for a chain they aren't on (the claim's domain names QIE).
      if (chainId !== appChain.id) await switchChainAsync({ chainId: appChain.id });
      const issuedAt = Math.floor(Date.now() / 1000);
      const normalized = normalizeNgPhone(phone);
      const signature = await signTypedDataAsync({
        domain: { name: "Todoku", version: "1", chainId: appChain.id },
        types: DROP_CLAIM_TYPES,
        primaryType: "DropClaim",
        message: { drop: drop.id, phone: normalized, wallet: wallet as `0x${string}`, issuedAt: BigInt(issuedAt) },
      });
      setStep("send");
      const response = await fetch(`/api/drops/${drop.id}/claim`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ wallet, phone: normalized, network: drop.network ? (picked ?? null) : network, issuedAt, signature }),
      });
      const json = (await response.json().catch(() => null)) as { error?: { message?: string }; claim?: { receiptSlug?: string } } | null;
      if (!response.ok) throw new Error(json?.error?.message ?? "Couldn’t claim. Try again");
      try {
        if (json?.claim?.receiptSlug) localStorage.setItem(receiptKey(drop.id, wallet), json.claim.receiptSlug);
      } catch {
        // Private mode: the status still shows; only the receipt link is missing.
      }
      await queryClient.invalidateQueries({ queryKey: ["drop-claim", drop.id] });
      await queryClient.invalidateQueries({ queryKey: ["drop", drop.id] });
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      setError(/rejected|denied|cancel/i.test(message) ? "You closed the signature. Nothing was sent." : message);
    } finally {
      setStep("idle");
    }
  };

  return (
    <section className="space-y-4 rounded-[28px] border border-border bg-card p-5">
      <div className="space-y-2">
        <label htmlFor="drop-phone" className="px-1 font-mono text-[11px] uppercase tracking-[0.08em] text-muted-foreground">
          Your number
        </label>
        <div className="relative">
          <input
            id="drop-phone"
            name="phone"
            type="tel"
            inputMode="tel"
            autoComplete="tel-national"
            placeholder="e.g. 0803 123 4567…"
            value={formatNgPhone(phone)}
            onChange={(e) => setPhone(normalizeNgPhone(e.target.value))}
            className="amount h-16 w-full rounded-[20px] border border-border bg-background pl-4 pr-28 font-display text-2xl font-semibold tracking-[-0.03em] outline-none placeholder:text-muted-foreground/40 focus-visible:border-foreground"
          />
          {network ? (
            <span className="absolute right-3 top-1/2 flex -translate-y-1/2 items-center gap-1.5 rounded-full bg-butter py-1 pl-1 pr-3 text-sm font-semibold">
              <img width={24} height={24} decoding="async" src={NETWORK_LOGO[network]} alt="" className="size-6 rounded-full" />
              {NETWORK_NAME[network]}
            </span>
          ) : null}
        </div>
      </div>

      {!drop.network ? (
        <div role="radiogroup" onKeyDown={radioKeys} aria-label="Network" className="grid grid-cols-4 gap-2">
          {NETWORKS.map((n) => (
            <button
              key={n}
              type="button"
              role="radio"
              aria-checked={network === n}
              tabIndex={network === n || (!network && n === NETWORKS[0]) ? 0 : -1}
              onClick={() => setPicked(n)}
              className={cn(
                "flex flex-col items-center gap-1 rounded-[18px] border py-2.5 text-xs font-semibold transition-colors",
                network === n ? "border-foreground bg-background ring-1 ring-foreground" : "border-border hover:bg-muted",
              )}
            >
              <img width={32} height={32} decoding="async" src={NETWORK_LOGO[n]} alt="" className="size-8 rounded-full" />
              {NETWORK_NAME[n]}
            </button>
          ))}
        </div>
      ) : mismatch ? (
        <div className="rounded-[18px] bg-warning p-3 text-sm text-warning-foreground">
          This drop is {NETWORK_NAME[drop.network!]} {drop.kind}, and this looks like a {NETWORK_NAME[detected!]} number.{" "}
          <button type="button" onClick={() => setPicked(drop.network)} className="font-semibold underline underline-offset-4">
            It moved to {NETWORK_NAME[drop.network!]}
          </button>
        </div>
      ) : null}

      {error ? <FormError>{error}</FormError> : null}

      <Button
        size="lg"
        className="w-full"
        loading={step !== "idle"}
        onClick={() => {
          // The button stays on: pressing it early says what is missing.
          if (!complete) return setError("Enter the 11-digit number the airtime should go to.");
          if (!network) return setError("Pick the network this number is on.");
          if (mismatch) return setError(`This drop is ${NETWORK_NAME[drop.network!]} only. Tap “It moved” if the number is on ${NETWORK_NAME[drop.network!]} now.`);
          void claim();
        }}
      >
        {step === "idle" ? <PenLine className="size-4" /> : null} Claim with a signature
      </Button>
      <p role="status" className="min-h-5 text-center text-sm text-muted-foreground">
        {step === "sign" ? "Sign in your wallet…" : step === "send" ? "Claiming…" : ""}
      </p>
      <p className="text-center text-xs text-muted-foreground">Free. No gas. One claim per person.</p>
    </section>
  );
}

/** Where the claim stands (polled while it moves), with its public receipt when this device made the claim. */
function ClaimStatus({ status, receipt }: { status: string; receipt: string | null }) {
  const delivered = status === "released" || status === "delivered" || status === "delivered_after_refund";
  const failed = status === "refunded" || status === "expired" || status === "reclaimed";
  return (
    <section role="status" className="space-y-4 rounded-[28px] border border-border bg-card p-5">
      <div className="flex items-center gap-3">
        <span
          className={cn(
            "grid size-11 shrink-0 place-items-center rounded-full",
            delivered ? "bg-success text-success-foreground" : failed ? "bg-refund-surface text-refund" : "bg-muted",
          )}
        >
          {delivered ? <Check className="size-5" /> : failed ? <RotateCcw className="size-5" /> : <Loader2 className="size-5 animate-spin" />}
        </span>
        <div className="min-w-0">
          <p className="font-display text-xl font-semibold tracking-[-0.03em]">
            {delivered ? "It’s on your phone" : failed ? "It didn’t go through" : "Sending your airtime"}
          </p>
          <p className="text-sm text-muted-foreground">
            {delivered
              ? "If your wallet is new, a little QIE for your first network fee is on its way too."
              : failed
                ? "The money went back into the drop. Try again, maybe with another number."
                : "Held on QIE, being delivered now. This usually takes seconds."}
          </p>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        {receipt ? (
          <Button asChild variant="outline" size="sm">
            <Link href={`/r/${receipt}`}>
              See the receipt <ArrowRight className="size-3.5" />
            </Link>
          </Button>
        ) : null}
        {delivered ? (
          <Button asChild size="sm">
            <Link href="/app">Pay your own bills with QIE</Link>
          </Button>
        ) : null}
      </div>
    </section>
  );
}
