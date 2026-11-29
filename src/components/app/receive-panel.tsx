/* eslint-disable @next/next/no-img-element -- local token marks */
"use client";

import { useQuery } from "@tanstack/react-query";
import { ArrowUpRight, Check, Copy, Share2 } from "lucide-react";
import { useMemo, useState } from "react";

import { QRCode } from "@/components/ui/qr-code";
import { QIE_TOKENS } from "@/config/tokens";
import { bridgeLink } from "@/lib/bridge";
import { formatNaira } from "@/lib/format";
import { appChain } from "@/lib/network";
import { pricesQuery } from "@/lib/query-keys";
import { cn } from "@/lib/utils";

import { IdentityName } from "./identity";

/**
 * Receive, done properly: your address as a scannable code with the QIE mark in the middle, the address in groups of
 * four so it can be read aloud and checked, copy and share, and "Request an amount": type naira, get a code a wallet
 * opens with the right QIE already filled in (EIP-681, `ethereum:<you>@1990?value=`). Every QIE token lands here;
 * the network warning is the one rule that loses money if ignored. Used by the Receive sheet and the Wallet page.
 */

type Mode = "address" | "request";

/** "0xAb7f 3242 4A61 …": groups of four after 0x, so a person can compare it with what their sender shows. */
function groups(address: string): string[] {
  const body = address.slice(2);
  return ["0x" + body.slice(0, 4), ...(body.slice(4).match(/.{1,4}/g) ?? [])];
}

/** Whole wei for a QIE amount, without floating-point drift beyond 9 decimals. */
function qieToWei(qie: number): bigint {
  const nano = BigInt(Math.round(qie * 1e9));
  return nano * 10n ** 9n;
}

export function ReceivePanel({ address, layout = "stack" }: { address: `0x${string}`; layout?: "stack" | "side" }) {
  const [mode, setMode] = useState<Mode>("address");
  const [naira, setNaira] = useState("");
  const [copied, setCopied] = useState<string | null>(null);
  const prices = useQuery(pricesQuery());

  const ngn = Number(naira.replace(/[^\d.]/g, "")) || 0;
  const qie = prices.data && prices.data.qieUsd > 0 ? ngn / prices.data.ngnPerUsd / prices.data.qieUsd : 0;
  const request = mode === "request" && qie > 0;
  const value = request ? `ethereum:${address}@${appChain.id}?value=${qieToWei(qie).toString()}` : address;
  const parts = useMemo(() => groups(address), [address]);

  const copy = async (text: string, what: string) => {
    await navigator.clipboard.writeText(text).catch(() => undefined);
    setCopied(what);
    setTimeout(() => setCopied(null), 1500);
  };
  const canShare = typeof navigator !== "undefined" && typeof navigator.share === "function";

  return (
    <div className="space-y-4">
      <div
        role="tablist"
        aria-label="Receive"
        className={cn("grid w-full max-w-xs grid-cols-2 rounded-full bg-muted p-1 text-sm font-semibold", layout === "stack" && "mx-auto")}
      >
        {(["address", "request"] as const).map((m) => (
          <button
            key={m}
            type="button"
            role="tab"
            aria-selected={mode === m}
            onClick={() => setMode(m)}
            className={cn(
              "whitespace-nowrap rounded-full px-3 py-1.5 transition-colors",
              mode === m ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {m === "address" ? "Address" : "Request amount"}
          </button>
        ))}
      </div>
      <div className={cn("grid gap-5", layout === "side" && "sm:grid-cols-[auto_minmax(0,1fr)] sm:items-start")}>
        <div className="relative mx-auto w-fit rounded-[26px] bg-white p-3 shadow-[0_10px_30px_-18px_rgb(22_22_23/0.45)] ring-1 ring-border">
          <QRCode
            value={value}
            size={layout === "side" ? 156 : 196}
            errorCorrection="H"
            color="#161617"
            aria-label={request ? "QR code asking for this amount of QIE" : "QR code of your QIE address"}
          />
          <img
            src="/logos/qie-mark.png"
            alt=""
            width={36}
            height={36}
            className="absolute left-1/2 top-1/2 size-9 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white p-1 ring-4 ring-white"
          />
        </div>

        <div className="min-w-0 space-y-3">
          {mode === "address" ? (
            <div className="space-y-2">
              <p className="font-display text-xl font-semibold tracking-[-0.03em]">
                <IdentityName address={address} />
              </p>
              <p translate="no" className="flex flex-wrap gap-x-1.5 gap-y-0.5 font-mono text-[13px] leading-relaxed">
                {parts.map((g, i) => (
                  <span key={i} className={i === 0 || i === parts.length - 1 ? "font-semibold text-foreground" : "text-muted-foreground"}>
                    {g}
                  </span>
                ))}
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              <label className="block">
                <span className="sr-only">Amount in naira</span>
                <span className="flex h-12 items-center gap-1 rounded-2xl border border-border bg-background px-4 focus-within:ring-2 focus-within:ring-ring">
                  <span className="font-display text-xl font-semibold text-muted-foreground">₦</span>
                  <input
                    inputMode="decimal"
                    autoFocus
                    value={naira}
                    onChange={(e) => setNaira(e.target.value)}
                    placeholder="2,000"
                    className="amount h-full min-w-0 flex-1 bg-transparent font-display text-xl font-semibold outline-none placeholder:text-muted-foreground/50"
                  />
                </span>
              </label>
              <p className="amount text-sm text-muted-foreground">
                {qie > 0
                  ? `${formatNaira(ngn)} ≈ ${qie.toFixed(4)} QIE at today’s QIEDEX price. Their wallet opens with it filled in.`
                  : "Type an amount; the code fills it in for them."}
              </p>
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void copy(value, request ? "link" : "address")}
              className="inline-flex h-10 items-center gap-2 rounded-full bg-foreground px-4 text-sm font-semibold text-background transition-opacity hover:opacity-90"
            >
              {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
              {copied ? "Copied" : request ? "Copy payment link" : "Copy address"}
            </button>
            {canShare ? (
              <button
                type="button"
                onClick={() => void navigator.share({ title: "My QIE address", text: value }).catch(() => undefined)}
                className="inline-flex h-10 items-center gap-2 rounded-full border border-border px-4 text-sm font-semibold hover:bg-muted"
              >
                <Share2 className="size-4" /> Share
              </button>
            ) : null}
          </div>

          <p className="rounded-2xl bg-butter/60 px-3 py-2 text-[13px] leading-snug text-foreground">
            <span className="font-semibold">{appChain.name} only.</span> Coins sent on BNB Chain, Ethereum or any other network won’t arrive here.
          </p>
        </div>
      </div>
    </div>
  );
}

/** What lands at your address: every official QIE token, in one strip of marks. */
export function AcceptedTokens({ className }: { className?: string }) {
  return (
    <div className={cn("flex items-center gap-3", className)}>
      <span className="flex -space-x-1.5">
        {QIE_TOKENS.map((t) => (
          <img
            key={t.symbol}
            src={t.logo}
            alt={t.symbol}
            title={t.symbol}
            width={24}
            height={24}
            className="size-6 rounded-full bg-white object-contain ring-2 ring-card"
          />
        ))}
      </span>
      <span className="text-[13px] text-muted-foreground">QIE, QUSDC and every token on QIE arrive here</span>
    </div>
  );
}

/** The two ways QIE reaches you from elsewhere: another chain (lands in this wallet) or an exchange withdrawal. */
export function WaysIn({ address }: { address: `0x${string}` }) {
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      <a
        href={bridgeLink({ to: "QIE", recipient: address })}
        target="_blank"
        rel="noreferrer"
        className="flex items-center justify-between gap-3 rounded-2xl border border-border px-4 py-3 transition-colors hover:bg-muted"
      >
        <span>
          <span className="block font-semibold">From another chain</span>
          <span className="block text-xs text-muted-foreground">USDC, ETH, BNB, SOL… lands here as QIE</span>
        </span>
        <ArrowUpRight className="size-4 shrink-0" />
      </a>
      <a
        href="/app/wallet#exchanges"
        className="flex items-center justify-between gap-3 rounded-2xl border border-border px-4 py-3 transition-colors hover:bg-muted"
      >
        <span>
          <span className="block font-semibold">From an exchange</span>
          <span className="block text-xs text-muted-foreground">Withdraw QIE on the QIE network</span>
        </span>
        <ArrowUpRight className="size-4 shrink-0" />
      </a>
    </div>
  );
}
