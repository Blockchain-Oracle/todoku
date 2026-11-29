import { z } from "zod";

import type { LaneId, RouterQuote, RouterStep } from "./types";

/**
 * Relay (relay.link), the primary router: it delivers WQIE on BNB Chain or Ethereum from every VM, with a native gas
 * top-up (context/bridge/02 §4.1, 09 §1). This file only parses: the server makes the call (it holds the key).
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
const stepSchema = z.object({
  id: z.string(),
  kind: z.enum(["transaction", "signature"]),
  requestId: z.string().nullish(),
  // keyless /quote
  items: z.array(z.object({ data: txData.nullish(), check })).optional(),
  // /quote/v3
  data: txData.nullish(),
  check,
});

export const relayQuoteSchema = z.object({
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

export function parseRelayQuote(json: unknown, lane: LaneId): RouterQuote {
  const q = relayQuoteSchema.parse(json);
  const steps: RouterStep[] = q.steps.flatMap((s) => {
    const parts = s.items?.length ? s.items.map((i) => ({ data: i.data, check: i.check })) : [{ data: s.data, check: s.check }];
    return parts.map((p, i) => ({
      id: parts.length > 1 ? `${s.id}-${i}` : s.id,
      kind: s.kind,
      chainId: p.data?.chainId ?? 0,
      tx: p.data ? { to: p.data.to as `0x${string}`, data: p.data.data as `0x${string}`, value: p.data.value, gas: p.data.gas } : undefined,
      check: p.check ?? undefined,
    }));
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
    requestId: q.steps.find((s) => s.requestId)?.requestId ?? null,
  };
}
