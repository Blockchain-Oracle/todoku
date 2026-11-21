"use client";

import { useCallback, useState } from "react";
import type { Hex } from "viem";
import { usePublicClient, useSendTransaction } from "wagmi";

import { CHAIN } from "@/config/constants";
import { appChain } from "@/lib/network";

/**
 * One wallet transaction with the step names the buttons show (plan: "Confirm in wallet…", "Confirming on QIE…").
 * Errors are turned into plain words; raw RPC messages never reach the screen.
 */

export type TxStep = "idle" | "wallet" | "confirming" | "done" | "error";

export function txErrorCopy(error: unknown): string {
  const text = `${(error as { name?: string })?.name ?? ""} ${(error as { shortMessage?: string; message?: string })?.shortMessage ?? (error as Error)?.message ?? ""}`.toLowerCase();
  if (text.includes("rejected") || text.includes("denied")) return "You cancelled it in your wallet.";
  if (text.includes("insufficient funds")) return "Not enough QIE for the network fee.";
  if (text.includes("reverted")) return "The network refused this transaction. Nothing was taken.";
  if (text.includes("chain") && text.includes("mismatch")) return "Switch your wallet to QIE first.";
  return "Something went wrong. Nothing was taken; try again.";
}

export function useTxFlow() {
  const client = usePublicClient({ chainId: appChain.id });
  const { sendTransactionAsync } = useSendTransaction();
  const [step, setStep] = useState<TxStep>("idle");
  const [error, setError] = useState<string | null>(null);

  const send = useCallback(
    async (tx: { to: Hex; data?: Hex; value?: bigint }): Promise<Hex | null> => {
      setError(null);
      try {
        setStep("wallet");
        const hash = await sendTransactionAsync({ ...tx, chainId: appChain.id });
        setStep("confirming");
        const receipt = await client!.waitForTransactionReceipt({ hash, pollingInterval: CHAIN.receiptPollMs });
        if (receipt.status !== "success") throw new Error("reverted");
        setStep("done");
        return hash;
      } catch (e) {
        setError(txErrorCopy(e));
        setStep("error");
        return null;
      }
    },
    [client, sendTransactionAsync],
  );

  return { send, step, error, busy: step === "wallet" || step === "confirming", reset: () => setStep("idle") };
}

export function stepLabel(step: TxStep, idle: string): string {
  if (step === "wallet") return "Confirm in wallet…";
  if (step === "confirming") return "Confirming on QIE…";
  return idle;
}
