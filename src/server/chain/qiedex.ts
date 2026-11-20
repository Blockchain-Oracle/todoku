import { QIE_APIS, QIE_CONTRACTS } from "@/config/chain";
import { QUOTE } from "@/config/constants";

/**
 * QIEDEX Swap API (public, keyless; returns quotes and unsigned transactions only).
 * Used to price "pay with QIE": how much native QIE buys exactly N micro-QUSDC, with slippage headroom.
 * The escrow does the swap itself (`payWithQIE` → router.swapETHForExactTokens), so only the numbers matter here.
 */

export interface QieForQusdcQuote {
  /** Expected QIE in, wei. */
  amountInWei: bigint;
  /** QIE to send with the payment (amountIn plus slippage, rounded up), wei. Leftover returns to the payer. */
  maxAmountInWei: bigint;
  priceImpactPct: number;
  totalCostPct: number;
  warnings: string[];
  requiresConfirmation: boolean;
  quotedAt: number;
}

export class QiedexQuoteError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "QiedexQuoteError";
  }
}

interface RawQuote {
  tradeType?: string;
  amountIn?: string;
  maxAmountIn?: string;
  amountOut?: string;
  priceImpactPct?: number;
  totalCostPct?: number;
  warnings?: Array<{ code?: string } | string>;
  requiresConfirmation?: boolean;
  method?: string;
  quotedAt?: number;
}

export async function quoteQieForExactQusdc(amountOutMicro: bigint): Promise<QieForQusdcQuote> {
  const url = new URL("/quote", QIE_APIS.qiedex);
  url.searchParams.set("tokenIn", "QIE");
  url.searchParams.set("tokenOut", QIE_CONTRACTS.qusdc);
  url.searchParams.set("amountOut", amountOutMicro.toString());
  url.searchParams.set("slippageBps", String(QUOTE.swapSlippageBps));

  const response = await fetch(url, { signal: AbortSignal.timeout(10_000), cache: "no-store" });
  if (!response.ok) throw new QiedexQuoteError(`QIEDEX quote failed: HTTP ${response.status}`);
  const raw = (await response.json()) as RawQuote;

  if (raw.tradeType !== "exactOut" || raw.method !== "swapETHForExactTokens") {
    throw new QiedexQuoteError("Unexpected QIEDEX quote shape");
  }
  if (!raw.amountIn || !raw.maxAmountIn || raw.amountOut !== amountOutMicro.toString()) {
    throw new QiedexQuoteError("QIEDEX quote is missing amounts");
  }

  return {
    amountInWei: BigInt(raw.amountIn),
    maxAmountInWei: BigInt(raw.maxAmountIn),
    priceImpactPct: raw.priceImpactPct ?? 0,
    totalCostPct: raw.totalCostPct ?? 0,
    warnings: (raw.warnings ?? []).map((w) => (typeof w === "string" ? w : (w.code ?? "warning"))),
    requiresConfirmation: Boolean(raw.requiresConfirmation),
    quotedAt: raw.quotedAt ?? Math.floor(Date.now() / 1000),
  };
}
