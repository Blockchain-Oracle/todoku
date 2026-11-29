"use client";

import { useQuery } from "@tanstack/react-query";
import { Check, Copy, TriangleAlert } from "lucide-react";
import { useMemo } from "react";
import { renderSVG } from "uqr";

import { Button } from "@/components/ui/button";
import { ResponsiveSheet } from "@/components/ui/responsive-sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { TokenLogo } from "@/components/ui/token-logo";
import { findChain } from "@/engine/chains";
import type { Token } from "@/engine/tokens";
import { api } from "@/features/flow/api";
import { useCopy } from "@/hooks/use-copy";
import { shortAddress } from "@/lib/format";

/**
 * "Send from an exchange or another wallet": a Relay deposit address that takes this token from anywhere
 * on its chain. WQIE lands at the person's own address on BNB Chain and they sign QIE's release in their EVM wallet as
 * usual; a refund comes back to that same address on the source chain.
 */
export function DepositSheet({
  open,
  onOpenChange,
  from,
  amountText,
  raw,
  user,
  slippageBps,
  recipient,
  onWatch,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  from: Token;
  amountText: string;
  raw: bigint;
  user: string;
  slippageBps: number | null;
  /** Someone else (or the person's Todoku wallet) the QIE goes on to after the release. */
  recipient?: { address: string; name: string | null } | null;
  onWatch: (deposit: { address: string; requestId: string; wqieOut: string; wqieMin: string }) => void;
}) {
  const chain = findChain(from.chainId);
  const deposit = useQuery({
    queryKey: ["deposit-address", from.chainId, from.address, raw.toString(), user],
    queryFn: () => api.depositAddress({ from: { chainId: from.chainId, address: from.address }, amount: raw.toString(), user, slippageBps }),
    enabled: open,
    staleTime: 5 * 60_000,
    retry: 1,
  });
  const qr = useMemo(() => (deposit.data ? renderSVG(deposit.data.address, { border: 1 }) : null), [deposit.data]);
  const address = useCopy();
  const amount = useCopy();

  return (
    <ResponsiveSheet open={open} onOpenChange={onOpenChange} title="Send from an exchange or another wallet">
      <div className="flex flex-col gap-4">
        <div className="flex items-center gap-3 rounded-[22px] bg-secondary/60 p-4">
          <TokenLogo logo={from.logo} symbol={from.symbol} chain={chain} size={34} />
          <div className="min-w-0 flex-1">
            <p className="font-display text-xl font-semibold tracking-[-0.03em]">
              {amountText} {from.symbol}
            </p>
            <p className="text-sm text-muted-foreground">on {chain?.name}, from any wallet or exchange</p>
          </div>
          <button type="button" onClick={() => amount.copy(amountText)} className="inline-flex h-8 shrink-0 items-center gap-1 rounded-full bg-card px-3 text-xs font-semibold ring-1 ring-border hover:bg-secondary">
            {amount.copied ? <Check aria-hidden className="size-3.5" /> : <Copy aria-hidden className="size-3.5" />}
            {amount.copied ? "Copied" : "Amount"}
          </button>
        </div>

        {deposit.error ? (
          <p role="alert" className="rounded-[18px] bg-danger-surface px-4 py-3 text-sm text-destructive">
            {deposit.error.message}
          </p>
        ) : (
          <div className="flex items-center gap-4">
            {qr ? (
              // The QR is the address itself (plain text), drawn as SVG in the page's own colours.
              <div aria-label="QR code of the deposit address" className="size-36 shrink-0 rounded-2xl bg-white p-2 [&_svg]:size-full" dangerouslySetInnerHTML={{ __html: qr }} />
            ) : (
              <Skeleton className="size-36 shrink-0 rounded-2xl" />
            )}
            <div className="flex min-w-0 flex-1 flex-col gap-2">
              <span className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">Deposit address</span>
              {deposit.data ? <span className="break-all font-mono text-sm">{deposit.data.address}</span> : <Skeleton className="h-10 w-full rounded-lg" />}
              <button
                type="button"
                disabled={!deposit.data}
                onClick={() => deposit.data && address.copy(deposit.data.address)}
                className="inline-flex h-9 w-fit items-center gap-1.5 rounded-full bg-card px-3 text-sm font-semibold ring-1 ring-border hover:bg-secondary disabled:opacity-50"
              >
                {address.copied ? <Check aria-hidden className="size-4" /> : <Copy aria-hidden className="size-4" />}
                {address.copied ? "Copied" : "Copy address"}
              </button>
            </div>
          </div>
        )}

        <p className="flex items-start gap-2 rounded-[18px] bg-warning px-4 py-3 text-sm text-warning-foreground">
          <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
          Only {from.symbol} on {chain?.name}. Another network or token can be lost.
        </p>
        <p className="px-1 text-sm text-muted-foreground">
          It lands at {shortAddress(user)} on BNB Chain and you sign the release there to get QIE
          {recipient ? <>, then send it on to {recipient.name ?? shortAddress(recipient.address)} on QIE</> : null}. If it can&apos;t be filled, it comes back to{" "}
          {shortAddress(user)} on {chain?.name}.
        </p>

        <Button className="h-14 rounded-[22px] text-base" disabled={!deposit.data} onClick={() => deposit.data && onWatch({ address: deposit.data.address, requestId: deposit.data.requestId, wqieOut: deposit.data.wqieOut, wqieMin: deposit.data.wqieMin })}>
          I&apos;ve sent it · watch for it
        </Button>
      </div>
    </ResponsiveSheet>
  );
}
