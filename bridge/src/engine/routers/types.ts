/** What every router adapter hands the engine (context/bridge/09 "adapter interface"). */

export type RouterId = "relay" | "lifi";
export type LaneId = "bsc" | "eth";

export interface RouterStep {
  id: string;
  kind: "transaction" | "signature";
  chainId: number;
  tx?: { to: `0x${string}`; data: `0x${string}`; value: string; gas?: string };
  /** Relay's status endpoint for the step, when it has one. */
  check?: { endpoint: string; method: string };
}

export interface RouterQuote {
  router: RouterId;
  lane: LaneId;
  /** Raw WQIE the router delivers to the user's own address on the lane chain. */
  amountOut: bigint;
  /** What the router promises at least, after slippage. */
  amountOutMin: bigint;
  usdIn: number | null;
  usdOut: number | null;
  /** Native gas delivered with the fill so the user can sign the burn. */
  gasTopup: { amount: bigint; usd: number } | null;
  fees: { gasUsd: number; relayerUsd: number; appUsd: number };
  etaSeconds: number;
  /** Price impact of the swaps alone (pool depth), and everything the route costs, in percent (negative = loss). */
  swapImpactPct: number | null;
  totalImpactPct: number | null;
  steps: RouterStep[];
  requestId: string | null;
}
