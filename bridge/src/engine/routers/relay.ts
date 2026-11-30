import { z } from "zod";

import type { LaneId, RouterQuote, RouterStep } from "./types";

/**
 * Relay (relay.link), the primary router: it delivers WQIE on BNB Chain or Ethereum from every VM, with a native gas
 * top-up. This file only parses: the server makes the call (it holds the key).
 * Both response shapes are read: the keyless /quote (steps[].items[]) and /quote/v3 (flat steps: data and check on
 * the step itself, 09 §0 correction 1).
 */

const num = z.union([z.string(), z.number()]).transform(Number);
const amountUsd = z.object({ amountUsd: z.string().nullish() }).nullish();

const txData = z.object({
  to: z.string(),
  data: z.string(),
  value: z.union([z.string(), z.number()]).transform(String).default("0"),
  chainId: z.number(),
  gas: z.union([z.string(), z.number()]).transform(String).optional(),
});
const check = z.object({ endpoint: z.string(), method: z.string() }).nullish();
/** A signature item (gasless USDC, `usePermit`): an EIP-712 message and where to post the signature. */
const signData = z.object({
  sign: z.object({
    signatureKind: z.literal("eip712"),
    domain: z.record(z.string(), z.unknown()),
    types: z.record(z.string(), z.array(z.object({ name: z.string(), type: z.string() }))),
    primaryType: z.string(),
    value: z.record(z.string(), z.unknown()),
  }),
  post: z.object({ endpoint: z.string(), method: z.string(), body: z.record(z.string(), z.unknown()) }),
});
/** Solana: instructions (hex data) and lookup tables, for a v0 transaction. */
const svmData = z.object({
  instructions: z.array(z.object({ programId: z.string(), keys: z.array(z.object({ pubkey: z.string(), isSigner: z.boolean(), isWritable: z.boolean() })), data: z.string() })),
  addressLookupTableAddresses: z.array(z.string()).default([]),
});
/** Tron: a TriggerSmartContract call. */
const tvmData = z.object({
  type: z.string(),
  parameter: z.object({ owner_address: z.string(), contract_address: z.string(), data: z.string(), call_value: z.number().optional() }),
});
/** TON: TON Connect messages. */
const tonData = z.object({
  messages: z.array(z.object({ to: z.string(), value: z.union([z.string(), z.number()]).transform(String), body: z.string().optional(), bounce: z.boolean().optional(), mode: z.number().optional() })),
});
const itemData = z.union([signData, txData, svmData, tvmData, tonData]);
const stepSchema = z.object({
  id: z.string(),
  kind: z.enum(["transaction", "signature"]),
  requestId: z.string().nullish(),
  // keyless /quote
  items: z.array(z.object({ data: itemData.nullish(), check })).optional(),
  // /quote/v3
  data: itemData.nullish(),
  check,
  // A deposit address: a plain address on the keyless /quote, an object on /quote/v3.
  depositAddress: z.union([z.string(), z.object({ address: z.string() })]).nullish(),
});

type ItemData = z.infer<typeof itemData>;
const isSign = (d: ItemData | null | undefined): d is z.infer<typeof signData> => Boolean(d && "sign" in d);

export const relayQuoteSchema = z.object({
  /** /quote/v3 names the request here (its steps carry none); the keyless /quote names it on each step. */
  requestId: z.string().nullish(),
  steps: z.array(stepSchema),
  fees: z.object({ gas: amountUsd, relayer: amountUsd, app: amountUsd }).partial(),
  details: z.object({
    currencyIn: z.object({ amountUsd: z.string().nullish() }).nullish(),
    currencyOut: z.object({ amount: z.string(), minimumAmount: z.string().nullish(), amountUsd: z.string().nullish() }),
    currencyGasTopup: z.object({ amount: z.string().nullish(), amountUsd: z.string().nullish() }).nullish(),
    timeEstimate: num.nullish(),
    totalImpact: z.object({ percent: num.nullish() }).nullish(),
    swapImpact: z.object({ percent: num.nullish() }).nullish(),
  }),
});

const usd = (v: string | null | undefined): number => (v ? Number(v) : 0);
const usdOrNull = (v: string | null | undefined): number | null => (v ? Number(v) : null);

export function parseRelayQuote(json: unknown, lane: LaneId, origin = 0): RouterQuote {
  const q = relayQuoteSchema.parse(json);
  const steps: RouterStep[] = q.steps.flatMap((s) => {
    const parts = s.items?.length ? s.items.map((i) => ({ data: i.data, check: i.check })) : [{ data: s.data, check: s.check }];
    return parts.map((p, i): RouterStep => {
      const id = parts.length > 1 ? `${s.id}-${i}` : s.id;
      if (isSign(p.data)) {
        const { sign, post } = p.data;
        const chainId = Number(sign.domain.chainId ?? 0);
        return { id, kind: "signature", chainId, sign: { domain: sign.domain, types: sign.types, primaryType: sign.primaryType, value: sign.value, post }, check: p.check ?? undefined };
      }
      const d = p.data;
      // Non-EVM steps carry no chain id of their own: they run on the quote's origin chain.
      if (d && "instructions" in d) return { id, kind: s.kind, chainId: origin, svm: d, check: p.check ?? undefined };
      if (d && "parameter" in d) return { id, kind: s.kind, chainId: origin, tvm: d, check: p.check ?? undefined };
      if (d && "messages" in d) return { id, kind: s.kind, chainId: origin, ton: d, check: p.check ?? undefined };
      const tx = d && "to" in d ? d : null;
      return {
        id,
        kind: s.kind,
        chainId: tx?.chainId ?? 0,
        tx: tx ? { to: tx.to as `0x${string}`, data: tx.data as `0x${string}`, value: tx.value, gas: tx.gas } : undefined,
        check: p.check ?? undefined,
      };
    });
  });
  const out = q.details.currencyOut;
  const topup = q.details.currencyGasTopup;
  return {
    router: "relay",
    lane,
    amountOut: BigInt(out.amount),
    amountOutMin: BigInt(out.minimumAmount ?? out.amount),
    usdIn: usdOrNull(q.details.currencyIn?.amountUsd),
    usdOut: usdOrNull(out.amountUsd),
    gasTopup: topup?.amount ? { amount: BigInt(topup.amount), usd: usd(topup.amountUsd) } : null,
    fees: { gasUsd: usd(q.fees.gas?.amountUsd), relayerUsd: usd(q.fees.relayer?.amountUsd), appUsd: usd(q.fees.app?.amountUsd) },
    etaSeconds: q.details.timeEstimate ?? 30,
    swapImpactPct: q.details.swapImpact?.percent ?? null,
    totalImpactPct: q.details.totalImpact?.percent ?? null,
    steps,
    // The request to follow: on the steps (keyless /quote), at the top (/quote/v3), or in a step's status check.
    requestId:
      q.steps.find((s) => s.requestId)?.requestId ??
      q.requestId ??
      q.steps.map((s) => s.check?.endpoint ?? s.items?.find((i) => i.check)?.check?.endpoint).find(Boolean)?.match(/requestId=(0x[0-9a-fA-F]+)/)?.[1] ??
      null,
    depositAddress: (() => {
      const d = q.steps.find((s) => s.depositAddress)?.depositAddress;
      return typeof d === "string" ? d : (d?.address ?? null);
    })(),
  };
}
