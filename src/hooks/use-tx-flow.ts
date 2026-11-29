"use client";

import { useCallback, useState } from "react";
import { BaseError, type Hex, type TransactionReceipt, decodeErrorResult } from "viem";
import { usePublicClient, useSendTransaction, useSwitchChain } from "wagmi";

import { useConnection } from "@/hooks/use-connection";
import { CHAIN } from "@/config/constants";
import { todokuEscrowAbi } from "@/lib/abi/escrow";
import { appChain } from "@/lib/network";

/**
 * One wallet transaction with the step names the buttons show (plan: "Confirm in wallet…", "Confirming on QIE…").
 * Plan's write flow: simulate with the real payer address first (a call that would fail never reaches the wallet),
 * gas limit at 1.2× the estimate, write, hand the hash over at once, then wait for the receipt.
 * Errors are turned into plain words; raw RPC messages never reach the screen.
 *
 * Contracts that report failure through return codes instead of reverting (QIELend, a Compound fork) pass
 * `precheck` (a simulation whose answer must be "ok", run before the wallet opens) and `check` (reads the receipt's
 * events: a mined transaction can still have done nothing). Each returns null when fine, or the words to show.
 */

export type TxStep = "idle" | "checking" | "wallet" | "confirming" | "done" | "error";

/** The escrow's custom errors, in words (TodokuEscrow.sol). */
export const QUOTE_EXPIRED_COPY = "The price expired before you paid. Get a new price and try again.";

const ESCROW_ERRORS: [string, string][] = [
  ["QuoteExpired", QUOTE_EXPIRED_COPY],
  ["OrderExists", "This order was already paid."],
  ["WrongPayer", "Pay from the wallet that asked for the price."],
  ["AmountOutOfRange", "That amount is over the limit for one order."],
  ["NotHeld", "This payment isn’t held any more; it was already settled."],
  ["TooEarly", "It’s too early to take this back yourself."],
  ["NotPayer", "Only the wallet that paid can take it back."],
  ["EnforcedPause", "Payments are paused for a moment. Nothing was taken."],
];

/** The escrow error a failed call or estimate carries in its revert data, if any. */
function escrowErrorName(error: unknown): string | null {
  if (!(error instanceof BaseError)) return null;
  const withData = error.walk((cause) => {
    const data = (cause as { data?: unknown }).data;
    return typeof data === "string" && data.startsWith("0x") && data.length >= 10;
  }) as { data?: Hex } | null;
  if (!withData?.data) return null;
  try {
    return decodeErrorResult({ abi: todokuEscrowAbi, data: withData.data }).errorName;
  } catch {
    return null;
  }
}

export function txErrorCopy(error: unknown): string {
  const e = error as { name?: string; shortMessage?: string; message?: string; details?: string };
  const text = `${escrowErrorName(error) ?? ""} ${e?.name ?? ""} ${e?.shortMessage ?? ""} ${e?.details ?? ""} ${e?.message ?? ""}`;
  const lower = text.toLowerCase();
  if (lower.includes("rejected") || lower.includes("denied")) return "You cancelled it in your wallet.";
  if (lower.includes("insufficient funds")) return "Not enough QIE for this payment and its network fee.";
  for (const [name, copy] of ESCROW_ERRORS) if (text.includes(name)) return copy;
  if (lower.includes("chain") && lower.includes("mismatch")) return "Switch your wallet to QIE first.";
  if (lower.includes("reverted")) return "The network refused this transaction. Nothing was taken.";
  return "Something went wrong. Nothing was taken; try again.";
}

const GAS_PERCENT = BigInt(Math.round(CHAIN.gasLimitMultiplier * 100));

export function useTxFlow() {
  const client = usePublicClient({ chainId: appChain.id });
  const { address, chainId } = useConnection();
  const { sendTransactionAsync } = useSendTransaction();
  const { switchChainAsync } = useSwitchChain();
  const [step, setStep] = useState<TxStep>("idle");
  const [error, setError] = useState<string | null>(null);
  // Sent by the wallet, but its receipt couldn't be read (a slow node, a timeout): it may still land, so callers that
  // would otherwise offer the same action again wait for this hash instead.
  const [unconfirmed, setUnconfirmed] = useState<Hex | null>(null);

  const send = useCallback(
    async (
      tx: { to: Hex; data?: Hex; value?: bigint },
      options: {
        onHash?: (hash: Hex) => void | Promise<void>;
        precheck?: () => Promise<string | null>;
        check?: (receipt: TransactionReceipt) => string | null;
      } = {},
    ): Promise<Hex | null> => {
      setError(null);
      setUnconfirmed(null);
      let sent: Hex | null = null;
      try {
        if (!client || !address) throw new Error("Wallet not connected");
        setStep("checking");
        const refused = await options.precheck?.();
        if (refused) {
          setError(refused);
          setStep("error");
          return null;
        }
        const estimate = await client.estimateGas({ account: address, ...tx });
        setStep("wallet");
        // The wallet moves to QIE here (adding it if it doesn't know chain 1990), so nobody sees a network banner.
        if (chainId !== appChain.id) await switchChainAsync({ chainId: appChain.id });
        const hash = await sendTransactionAsync({
          ...tx,
          chainId: appChain.id,
          gas: (estimate * GAS_PERCENT) / 100n,
        });
        sent = hash;
        setStep("confirming");
        await options.onHash?.(hash);
        const receipt = await client.waitForTransactionReceipt({ hash, pollingInterval: CHAIN.receiptPollMs });
        if (receipt.status !== "success") throw new Error("reverted");
        const problem = options.check?.(receipt);
        if (problem) {
          setError(problem);
          setStep("error");
          return null;
        }
        setStep("done");
        return hash;
      } catch (e) {
        // Once the wallet has sent it, it may still land: never tell people nothing was taken.
        const pending = sent !== null && !String((e as Error)?.message).includes("reverted");
        if (pending) setUnconfirmed(sent);
        setError(pending ? "Sent to QIE but not confirmed yet. Check your wallet’s activity before trying again." : txErrorCopy(e));
        setStep("error");
        return null;
      }
    },
    [address, chainId, client, sendTransactionAsync, switchChainAsync],
  );

  const reset = useCallback(() => {
    setStep("idle");
    setError(null);
    setUnconfirmed(null);
  }, []);

  return { send, step, error, unconfirmed, busy: step === "checking" || step === "wallet" || step === "confirming", reset };
}

export function stepLabel(step: TxStep, idle: string): string {
  if (step === "checking") return "Checking…";
  if (step === "wallet") return "Confirm in wallet…";
  if (step === "confirming") return "Confirming on QIE…";
  return idle;
}
