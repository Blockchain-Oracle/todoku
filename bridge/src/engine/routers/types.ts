/** What every router adapter hands the engine (context/bridge/09 "adapter interface"). */

export type RouterId = "relay" | "lifi" | "debridge";
export type LaneId = "bsc" | "eth";

/** An EIP-712 message to sign (Relay's gasless USDC: `ReceiveWithAuthorization`), and where Relay takes the signature. */
export interface RouterSign {
  domain: Record<string, unknown>;
  types: Record<string, { name: string; type: string }[]>;
  primaryType: string;
  value: Record<string, unknown>;
  post: { endpoint: string; method: string; body: Record<string, unknown> };
}

export interface RouterStep {
  id: string;
  kind: "transaction" | "signature";
  chainId: number;
  tx?: { to: `0x${string}`; data: `0x${string}`; value: string; gas?: string };
  /** A signature step: sign this, then post it (the person pays no gas). */
  sign?: RouterSign;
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
