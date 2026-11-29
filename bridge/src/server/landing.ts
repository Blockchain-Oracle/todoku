import "server-only";

import { formatUnits } from "viem";

import { QIE_SIDE } from "@/engine/pairs";
import type { Token } from "@/engine/tokens";
import type { TransferRowView } from "@/features/explorer/row";
import { getLedger, ledgerTotals, queryLedger } from "@/server/explorer";
import { quoteRoutes } from "@/server/quote";

/**
 * What the landing page shows, all of it real: one live quote (25 USDC on Base into native QIE, the most common trip)
 * and the explorer's own totals and latest transfers. Read per request after `connection()`, memoised for a minute.
 */

const SAMPLE_FROM: Token = {
  chainId: 8453,
  address: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913",
  symbol: "USDC",
  name: "USD Coin",
  decimals: 6,
  logo: "https://coin-images.coingecko.com/coins/images/6319/large/usdc.png?1696506694",
};
const SAMPLE_AMOUNT = 25;
const MEMO_MS = 60_000;

export interface SampleQuote {
  amountIn: number;
  from: Token;
  qieOut: number;
  usdOut: number | null;
  etaSeconds: number;
  signatures: number;
  /** The chain QIE's bridge step runs on for this quote (BNB Chain or Ethereum). */
  viaChainId: number;
  /** Every cost on the route, as the card lists them, plus Todoku's (always 0). */
  costs: { label: string; usd: number }[];
}

export interface LandingData {
  sample: SampleQuote | null;
  totals: ReturnType<typeof ledgerTotals>;
  latest: TransferRowView[];
}

let memo: { at: number; value: LandingData } | null = null;

async function sampleQuote(): Promise<SampleQuote | null> {
  try {
    const result = await quoteRoutes(
      { from: SAMPLE_FROM, to: QIE_SIDE[0], amount: String(SAMPLE_AMOUNT * 10 ** SAMPLE_FROM.decimals), slippageBps: null },
      AbortSignal.timeout(6_000),
    );
    const best = result.routes.find((r) => !r.conditions.some((c) => c.blocks));
    if (!best) return null;
    return {
      amountIn: SAMPLE_AMOUNT,
      from: SAMPLE_FROM,
      qieOut: Number(formatUnits(best.qieOut, 18)),
      usdOut: best.usdOut,
      etaSeconds: best.etaSeconds,
      signatures: best.signatures,
      viaChainId: best.viaChainId,
      costs: best.costs.some((c) => /todoku/i.test(c.label)) ? best.costs : [...best.costs, { label: "Todoku fee", usd: 0 }],
    };
  } catch {
    return null;
  }
}

export async function landingData(): Promise<LandingData> {
  if (memo && Date.now() - memo.at < MEMO_MS) return memo.value;
  const [sample, ledger] = await Promise.all([sampleQuote(), getLedger()]);
  const value: LandingData = {
    sample,
    totals: ledgerTotals(ledger.entries),
    latest: queryLedger(ledger.entries, {}).rows.slice(0, 3),
  };
  memo = { at: Date.now(), value };
  return value;
}
