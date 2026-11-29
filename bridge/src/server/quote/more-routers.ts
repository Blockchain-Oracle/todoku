import "server-only";

import { type Address, encodeFunctionData, erc20Abi, formatEther } from "viem";
import { z } from "zod";

import { chainById } from "@/engine/chains";
import type { LaneId, RouterQuote, RouterStep } from "@/engine/routers/types";
import { isNative } from "@/engine/tokens";
import { publicClient } from "@/server/chain/clients";
import { prices } from "@/server/prices";

/**
 * More routers for the lane's first leg (anything → WQIE on BNB Chain), revamp D5. Probed 2026-11-29 for $200 of USDC
 * on Base → WQIE on BNB Chain: deBridge 1,167.41 WQIE (+0.001 ETH fixed fee, so it's offered from $200), LI.FI
 * 1,166.38 (via Mayan, $0.50 fee). Both pay the person's own address; neither needs a key at this volume.
 */

export interface RouterInput {
  user: Address;
  originChainId: number;
  originCurrency: string;
  destinationChainId: number;
  destinationCurrency: string;
  amount: string;
  slippageBps: number | null;
  lane: LaneId;
  /** No wallet yet: a price only (deBridge's compliance screen rejects placeholder addresses, so none is sent). */
  priceOnly?: boolean;
}

/** An approve step, only when the person's allowance for `spender` is short (no wallet = assume it is). */
async function approveStep(input: RouterInput, spender: Address, id: string): Promise<RouterStep[]> {
  if (isNative({ address: input.originCurrency })) return [];
  const allowance = await publicClient(input.originChainId)
    .readContract({ address: input.originCurrency as Address, abi: erc20Abi, functionName: "allowance", args: [input.user, spender] })
    .catch(() => 0n);
  if (allowance >= BigInt(input.amount)) return [];
  const data = encodeFunctionData({ abi: erc20Abi, functionName: "approve", args: [spender, BigInt(input.amount)] });
  return [{ id: `approve-${id}`, kind: "transaction", chainId: input.originChainId, tx: { to: input.originCurrency as Address, data, value: "0" } }];
}

const priceOnlySteps = (input: RouterInput): RouterStep[] => [
  ...(isNative({ address: input.originCurrency }) ? [] : [{ id: "approve", kind: "transaction" as const, chainId: input.originChainId }]),
  { id: "deposit", kind: "transaction", chainId: input.originChainId },
];

const impact = (usdIn: number | null, usdOut: number | null) => (usdIn && usdOut ? ((usdOut - usdIn) / usdIn) * 100 : null);

// ---------- deBridge (DLN) ----------

const dln = z.object({
  estimation: z.object({
    srcChainTokenIn: z.object({ approximateUsdValue: z.number().nullish() }),
    dstChainTokenOut: z.object({ amount: z.string(), recommendedAmount: z.string().nullish(), approximateUsdValue: z.number().nullish() }),
    costsDetails: z.array(z.object({ type: z.string(), payload: z.object({ feeApproximateUsdValue: z.string().nullish() }).partial().nullish() })).nullish(),
  }),
  /** Absent in an estimate (no addresses sent): only a connected wallet gets a transaction. */
  tx: z.object({ to: z.string(), data: z.string(), value: z.string() }).partial().nullish(),
  orderId: z.string().nullish(),
  fixFee: z.string().nullish(),
  order: z.object({ approximateFulfillmentDelay: z.number().nullish() }).nullish(),
});

export async function debridgeQuote(input: RouterInput, signal: AbortSignal): Promise<RouterQuote> {
  const url = new URL("https://dln.debridge.finance/v1.0/dln/order/create-tx");
  url.search = new URLSearchParams({
    srcChainId: String(input.originChainId),
    srcChainTokenIn: input.originCurrency,
    srcChainTokenInAmount: input.amount,
    dstChainId: String(input.destinationChainId),
    dstChainTokenOut: input.destinationCurrency,
    dstChainTokenOutAmount: "auto",
    // The person is the order's authority on both sides: only they can change or cancel it.
    ...(input.priceOnly
      ? {}
      : { dstChainTokenOutRecipient: input.user, senderAddress: input.user, srcChainOrderAuthorityAddress: input.user, dstChainOrderAuthorityAddress: input.user }),
    prependOperatingExpenses: "true",
  }).toString();
  const response = await fetch(url, { signal, cache: "no-store" });
  const json: unknown = await response.json().catch(() => null);
  if (!response.ok) throw new Error((json as { errorMessage?: string } | null)?.errorMessage ?? `deBridge answered ${response.status}`);
  const q = dln.parse(json);
  const chain = chainById(input.originChainId);
  const nativeUsd = (await prices([chain.nativePriceKey]))[chain.nativePriceKey] ?? 0;
  const fixUsd = q.fixFee ? Number(formatEther(BigInt(q.fixFee))) * nativeUsd : 0;
  const protocolUsd = (q.estimation.costsDetails ?? []).reduce((s, c) => s + Number(c.payload?.feeApproximateUsdValue ?? 0), 0);
  const usdIn = q.estimation.srcChainTokenIn.approximateUsdValue ?? null;
  const usdOut = q.estimation.dstChainTokenOut.approximateUsdValue ?? null;
  const out = BigInt(q.estimation.dstChainTokenOut.recommendedAmount ?? q.estimation.dstChainTokenOut.amount);
  const tx = q.tx?.to && q.tx.data ? { to: q.tx.to as Address, data: q.tx.data as `0x${string}`, value: q.tx.value ?? "0" } : null;
  if (!tx && !input.priceOnly) throw new Error("deBridge sent no transaction for this order");
  return {
    router: "debridge",
    lane: input.lane,
    // DLN fills the exact amount it promises (a solver delivers it or the order waits): out = at least.
    amountOut: out,
    amountOutMin: out,
    usdIn,
    usdOut,
    gasTopup: null,
    fees: { gasUsd: 0, relayerUsd: fixUsd + protocolUsd, appUsd: 0 },
    etaSeconds: q.order?.approximateFulfillmentDelay ?? 10,
    swapImpactPct: null,
    totalImpactPct: impact(usdIn, usdOut),
    // A price-only quote has no order to sign (its tx pays nobody): the card asks to connect first.
    // A price-only quote counts the signatures it would take (an approve for a token, then the deposit) but carries no
    // transaction: after connecting, the card prices it again with the person's own address.
    steps: input.priceOnly || !tx ? priceOnlySteps(input) : [...(await approveStep(input, tx.to, "debridge")), { id: "deposit", kind: "transaction", chainId: input.originChainId, tx }],
    requestId: q.orderId ?? null,
  };
}

// ---------- LI.FI ----------

const lifi = z.object({
  tool: z.string().nullish(),
  estimate: z.object({
    toAmount: z.string(),
    toAmountMin: z.string(),
    fromAmountUSD: z.string().nullish(),
    toAmountUSD: z.string().nullish(),
    executionDuration: z.number().nullish(),
    approvalAddress: z.string().nullish(),
    feeCosts: z.array(z.object({ amountUSD: z.string().nullish() })).nullish(),
    gasCosts: z.array(z.object({ amountUSD: z.string().nullish() })).nullish(),
  }),
  transactionRequest: z.object({ to: z.string(), data: z.string(), value: z.string() }),
});

export async function lifiQuote(input: RouterInput, signal: AbortSignal): Promise<RouterQuote> {
  const url = new URL("https://li.quest/v1/quote");
  url.search = new URLSearchParams({
    fromChain: String(input.originChainId),
    toChain: String(input.destinationChainId),
    fromToken: input.originCurrency,
    toToken: input.destinationCurrency,
    fromAmount: input.amount,
    fromAddress: input.user,
    toAddress: input.user,
    ...(input.slippageBps !== null ? { slippage: String(input.slippageBps / 10_000) } : {}),
  }).toString();
  const response = await fetch(url, { signal, cache: "no-store" });
  const json: unknown = await response.json().catch(() => null);
  if (!response.ok) throw new Error((json as { message?: string } | null)?.message ?? `LI.FI answered ${response.status}`);
  const q = lifi.parse(json);
  const e = q.estimate;
  const sum = (xs: { amountUSD?: string | null }[] | null | undefined) => (xs ?? []).reduce((s, x) => s + Number(x.amountUSD ?? 0), 0);
  const usdIn = e.fromAmountUSD ? Number(e.fromAmountUSD) : null;
  const usdOut = e.toAmountUSD ? Number(e.toAmountUSD) : null;
  const tx = q.transactionRequest;
  const deposit: RouterStep = { id: "deposit", kind: "transaction", chainId: input.originChainId, tx: { to: tx.to as Address, data: tx.data as `0x${string}`, value: BigInt(tx.value).toString() } };
  return {
    router: "lifi",
    lane: input.lane,
    amountOut: BigInt(e.toAmount),
    amountOutMin: BigInt(e.toAmountMin),
    usdIn,
    usdOut,
    gasTopup: null,
    fees: { gasUsd: sum(e.gasCosts), relayerUsd: sum(e.feeCosts), appUsd: 0 },
    etaSeconds: e.executionDuration ?? 60,
    swapImpactPct: null,
    totalImpactPct: impact(usdIn, usdOut),
    steps: [...(e.approvalAddress ? await approveStep(input, e.approvalAddress as Address, "lifi") : []), deposit],
    requestId: null,
  };
}

// ---------- status (the worker follows fills for every router) ----------

export type FillStatus = { state: "pending" | "filled" | "refunded" | "unknown"; fillTx?: string; refundTx?: string };

/** deBridge: the order made by this source transaction (its fill tx once a solver fulfilled it). */
export async function debridgeStatus(sourceTx: string): Promise<FillStatus> {
  const response = await fetch(`https://dln-api.debridge.finance/api/Orders/creationTxHash/${sourceTx}`, { signal: AbortSignal.timeout(6_000), cache: "no-store" }).catch(() => null);
  if (!response?.ok) return { state: "unknown" };
  const o = (await response.json().catch(() => null)) as { state?: string; fulfilledDstEventMetadata?: { transactionHash?: { stringValue?: string } } } | null;
  const fill = o?.fulfilledDstEventMetadata?.transactionHash?.stringValue;
  if (o?.state && ["Fulfilled", "SentUnlock", "ClaimedUnlock"].includes(o.state) && fill) return { state: "filled", fillTx: fill };
  if (o?.state === "ClaimedOrderCancel") return { state: "refunded" };
  return { state: "pending" };
}

/** LI.FI: the transfer started by this source transaction (DONE with the receiving tx, or REFUNDED). */
export async function lifiStatus(sourceTx: string): Promise<FillStatus> {
  const response = await fetch(`https://li.quest/v1/status?txHash=${sourceTx}`, { signal: AbortSignal.timeout(6_000), cache: "no-store" }).catch(() => null);
  if (!response?.ok) return { state: "unknown" };
  const s = (await response.json().catch(() => null)) as { status?: string; substatus?: string; receiving?: { txHash?: string } } | null;
  if (s?.status === "DONE" && s.substatus === "REFUNDED") return { state: "refunded", refundTx: s.receiving?.txHash };
  if (s?.status === "DONE" && s.receiving?.txHash) return { state: "filled", fillTx: s.receiving.txHash };
  return { state: "pending" };
}
