"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useCallback } from "react";
import { type Address, type Hex, encodeFunctionData, erc20Abi } from "viem";
import { usePublicClient } from "wagmi";

import { todokuEscrowAbi } from "@/lib/abi/escrow";
import { appChain, qusdcAddress } from "@/lib/network";
import type { QuoteResult } from "@/server/orders/service";

import { useTxFlow } from "./use-tx-flow";

/**
 * Pays a signed quote into the escrow. QIE: one `payWithQIE` with the quote's QIE ceiling (the escrow swaps on
 * QIEDEX and returns whatever is left). QUSDC: an exact-amount approval when the allowance is short, then
 * `payWithQUSDC`. The hash goes to the server the moment the wallet returns it and the order page opens; the
 * page then follows the order from the chain.
 */

export type Quote = QuoteResult;

function quoteArgs(quote: Quote) {
  return [
    {
      payer: quote.payer,
      orderIds: [quote.chainOrderId],
      amounts: [BigInt(quote.amountQusdc)],
      expiry: BigInt(quote.expiry),
    },
    quote.signature,
  ] as const;
}

async function postTxHash(orderId: string, txHash: Hex): Promise<void> {
  // Best effort: the indexer finds the payment on its own if this request is lost.
  await fetch(`/api/orders/${orderId}/tx`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ txHash }),
  }).catch(() => undefined);
}

export function usePay() {
  const { send, step, error, busy, reset } = useTxFlow();
  const router = useRouter();
  const queryClient = useQueryClient();
  const client = usePublicClient({ chainId: appChain.id });

  const pay = useCallback(
    async (quote: Quote): Promise<boolean> => {
      const onHash = async (hash: Hex) => {
        await postTxHash(quote.orderId, hash);
        router.push(`/app/orders/${quote.orderId}`);
      };

      if (quote.asset === "QIE") {
        const data = encodeFunctionData({ abi: todokuEscrowAbi, functionName: "payWithQIE", args: quoteArgs(quote) });
        const hash = await send({ to: quote.escrow, data, value: BigInt(quote.maxQieWei ?? "0") }, { onHash });
        void queryClient.invalidateQueries({ queryKey: ["balance"] });
        return hash !== null;
      }

      if (!qusdcAddress || !client) return false;
      const amount = BigInt(quote.amountQusdc);
      const allowance = await client.readContract({
        address: qusdcAddress,
        abi: erc20Abi,
        functionName: "allowance",
        args: [quote.payer as Address, quote.escrow],
      });
      if (allowance < amount) {
        const approve = encodeFunctionData({ abi: erc20Abi, functionName: "approve", args: [quote.escrow, amount] });
        const approved = await send({ to: qusdcAddress, data: approve });
        if (!approved) return false;
      }
      const data = encodeFunctionData({ abi: todokuEscrowAbi, functionName: "payWithQUSDC", args: quoteArgs(quote) });
      const hash = await send({ to: quote.escrow, data }, { onHash });
      void queryClient.invalidateQueries({ queryKey: ["readContract"] });
      return hash !== null;
    },
    [client, queryClient, router, send],
  );

  return { pay, step, error, busy, reset };
}
