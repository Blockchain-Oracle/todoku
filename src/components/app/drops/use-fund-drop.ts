"use client";

import { useCallback, useState } from "react";
import { type Hex, encodeFunctionData, erc20Abi } from "viem";
import { usePublicClient } from "wagmi";

import { useConnection } from "@/hooks/use-connection";
import { approvalAmount } from "@/hooks/use-pay";
import { stepLabel, useTxFlow } from "@/hooks/use-tx-flow";
import { todokuEscrowAbi } from "@/lib/abi/escrow";
import { appChain, qusdcAddress } from "@/lib/network";
import type { FundingQuote } from "@/server/drops";

/**
 * Funds a drop's pot (C13) from the funder's wallet: a fresh signed price from the server, then one transaction,
 * `fundPotWithQIE` (QIEDEX swaps the QIE into exact QUSDC inside the escrow; leftover QIE comes back) or, for
 * QUSDC, an allowance first and then `fundPotWithQUSDC`. The hash goes to the server at once, so the drop opens as
 * soon as the receipt exists.
 */

export interface NewDropBody {
  title: string;
  message?: string;
  kind: "airtime" | "data";
  network: string | null;
  amountLocal?: number;
  planCode?: string;
  claims: number;
  hours: number;
  rule: "open" | "verified";
  asset: "QIE" | "QUSDC";
}

async function post<T>(url: string, body: unknown): Promise<T> {
  const response = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const json = (await response.json().catch(() => null)) as (T & { error?: { message?: string } }) | null;
  if (!response.ok) throw new Error(json?.error?.message ?? "Something went wrong");
  return json as T;
}

export function useFundDrop() {
  const flow = useTxFlow();
  const client = usePublicClient({ chainId: appChain.id });
  const { address } = useConnection();
  const [preparing, setPreparing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /** Starts a new drop (`body`) or prices an unfunded one again (`dropId`), then funds it. Returns the drop id. */
  const fund = useCallback(
    (first: { body: NewDropBody } | { dropId: string; asset: "QIE" | "QUSDC" }): Promise<string | null> => {
    const go = async (input: typeof first): Promise<string | null> => {
      setError(null);
      flow.reset();
      setPreparing(true);
      let quote: FundingQuote;
      try {
        quote =
          "body" in input
            ? (await post<{ quote: FundingQuote }>("/api/drops", input.body)).quote
            : (await post<{ quote: FundingQuote }>(`/api/drops/${input.dropId}/quote`, { asset: input.asset })).quote;
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
        setPreparing(false);
        return null;
      }
      setPreparing(false);

      const pq = {
        potId: quote.potId,
        funder: quote.funder,
        amount: BigInt(quote.amountQusdc),
        perClaim: BigInt(quote.perClaimQusdc),
        endsAt: BigInt(quote.endsAt),
        expiry: BigInt(quote.expiry),
      };
      const onHash = (hash: Hex) =>
        fetch(`/api/drops/${quote.dropId}/tx`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ txHash: hash }),
        }).then(() => undefined, () => undefined);

      if (quote.asset === "QUSDC") {
        if (!qusdcAddress || !client || !address) {
          setError("QUSDC isn’t available here");
          return quote.dropId;
        }
        const allowance = await client.readContract({
          address: qusdcAddress,
          abi: erc20Abi,
          functionName: "allowance",
          args: [address, quote.escrow],
        });
        if (allowance < pq.amount) {
          const approved = await flow.send({
            to: qusdcAddress,
            data: encodeFunctionData({ abi: erc20Abi, functionName: "approve", args: [quote.escrow, approvalAmount(pq.amount)] }),
          });
          if (!approved) return quote.dropId;
          // The approval took a moment: the price may be close to its end, so get a fresh one for the funding.
          return go({ dropId: quote.dropId, asset: "QUSDC" });
        }
        await flow.send(
          { to: quote.escrow, data: encodeFunctionData({ abi: todokuEscrowAbi, functionName: "fundPotWithQUSDC", args: [pq, quote.signature] }) },
          { onHash },
        );
        return quote.dropId;
      }

      await flow.send(
        {
          to: quote.escrow,
          data: encodeFunctionData({ abi: todokuEscrowAbi, functionName: "fundPotWithQIE", args: [pq, quote.signature] }),
          value: BigInt(quote.maxQieWei ?? "0"),
        },
        { onHash },
      );
      return quote.dropId;
    };
    return go(first);
    },
    [address, client, flow],
  );

  const busy = preparing || flow.busy;
  const label = (idle: string) => (preparing ? "Getting the price…" : stepLabel(flow.step, idle));
  return { fund, busy, done: flow.step === "done", error: error ?? flow.error, label };
}
