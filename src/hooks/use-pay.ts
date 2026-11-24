"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useCallback, useRef, useState } from "react";
import { type Address, type Hex, encodeFunctionData, erc20Abi } from "viem";

import { PAY } from "@/config/constants";
import { todokuEscrowAbi } from "@/lib/abi/escrow";
import { qusdcAddress } from "@/lib/network";
import type { QuoteResult } from "@/server/orders/service";

import { useTxFlow } from "./use-tx-flow";

/**
 * Pays a signed quote (one order, or every line of a bulk sale) into the escrow. QIE: one `payWithQIE` with the quote's QIE ceiling (the escrow swaps on
 * QIEDEX and returns whatever is left). QUSDC: `approve` is its own step before the price is fetched again
 * (an approval can take longer than a quote lives), then `payWithQUSDC`. The order page opens the moment the
 * wallet returns the hash; the hash is posted alongside, and the indexer finds the payment anyway if that post
 * is lost.
 */

export type Quote = QuoteResult;

/** Every line the quote pays for: one order, or a bulk sale's lines in the order they were signed. */
function quoteArgs(quote: Quote) {
  const lines = quote.lines?.length ? quote.lines : [{ chainOrderId: quote.chainOrderId, amountQusdc: quote.amountQusdc }];
  return [
    {
      payer: quote.payer,
      orderIds: lines.map((l) => l.chainOrderId),
      amounts: lines.map((l) => BigInt(l.amountQusdc)),
      expiry: BigInt(quote.expiry),
    },
    quote.signature,
  ] as const;
}

function postTxHash(orderId: string, txHash: Hex): void {
  void fetch(`/api/orders/${orderId}/tx`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ txHash }),
    keepalive: true,
  }).catch(() => undefined);
}

/** The allowance to ask for: the order plus a small buffer, so a re-priced quote still fits. */
export function approvalAmount(amountMicro: bigint): bigint {
  return (amountMicro * BigInt(10_000 + PAY.approveBufferBps) + 9_999n) / 10_000n;
}

export function usePay() {
  const { send, step, error, busy, reset } = useTxFlow();
  const router = useRouter();
  const queryClient = useQueryClient();
  // One payment at a time, even if Pay is tapped twice before the button disables.
  const inFlight = useRef(false);
  // Set once a payment has gone out: the sheet stops asking for prices (the spent one is removed from the cache, and
  // an open sheet would otherwise ask again at once, leaving a stray price behind).
  const [spent, setSpent] = useState(false);

  const pay = useCallback(
    async (quote: Quote, afterHash?: (hash: Hex) => void): Promise<boolean> => {
      if (inFlight.current) return false;
      inFlight.current = true;
      try {
        const onHash = (hash: Hex) => {
          postTxHash(quote.orderId, hash);
          afterHash?.(hash);
          setSpent(true);
          // This price is spent; never show it again.
          queryClient.removeQueries({ queryKey: ["quote"] });
          // A bulk sale opens its batch page: a status per line.
          router.push(quote.batchId ? `/app/agent/sales/${quote.batchId}` : `/app/orders/${quote.orderId}`);
        };
        const data =
          quote.asset === "QIE"
            ? encodeFunctionData({ abi: todokuEscrowAbi, functionName: "payWithQIE", args: quoteArgs(quote) })
            : encodeFunctionData({ abi: todokuEscrowAbi, functionName: "payWithQUSDC", args: quoteArgs(quote) });
        const value = quote.asset === "QIE" ? BigInt(quote.maxQieWei ?? "0") : undefined;
        const hash = await send({ to: quote.escrow, data, value }, { onHash });
        void queryClient.invalidateQueries({ queryKey: ["balance"] });
        void queryClient.invalidateQueries({ queryKey: ["readContract"] });
        return hash !== null;
      } finally {
        inFlight.current = false;
      }
    },
    [queryClient, router, send],
  );

  /** Lets the escrow take QUSDC for this order (and a little more, for a re-priced quote). */
  const approve = useCallback(
    async (spender: Address, amountMicro: bigint): Promise<boolean> => {
      if (!qusdcAddress || inFlight.current) return false;
      inFlight.current = true;
      try {
        const data = encodeFunctionData({
          abi: erc20Abi,
          functionName: "approve",
          args: [spender, approvalAmount(amountMicro)],
        });
        const hash = await send({ to: qusdcAddress, data });
        void queryClient.invalidateQueries({ queryKey: ["readContract"] });
        return hash !== null;
      } finally {
        inFlight.current = false;
      }
    },
    [queryClient, send],
  );

  return { pay, approve, step, error, busy, reset, spent };
}
