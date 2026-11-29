/**
 * Fee cover rules (context/bridge/fidelity/graph.md "Drip rules"; revamp A12: every chain a person signs on).
 * Gas measured 2026-11-29: a BNB Chain burn about $0.0014, an Ethereum burn about $0.0044 at 0.04 gwei; an approve +
 * Relay deposit under $0.01 on Base, Arbitrum, Optimism, Polygon and Avalanche (context/bridge/funding.md).
 */
export const DRIP = {
  /** The holding that proves the reason (the token being sent, or what a fill delivered) must be worth this much. */
  minReasonUsd: 2,
  /** Gas to send: the step's gas × live price × this margin. */
  margin: 1.5,
  /**
   * Never send more than this per cover, in USD. Ethereum is sized from live gas up to $1 (a $0.25 flat cap left exits
   * stranded when gas rose: bug B5). Chains missing here get no cover.
   */
  maxUsd: { 1: 1, 56: 0.05, 8453: 0.05, 42161: 0.05, 10: 0.05, 137: 0.05, 43114: 0.1, 1990: 0.01, 792703809: 0.5, 728126428: 9 } as Record<number, number>,
  /** A bigger proof where a cover costs more (Tron's energy is about $7): the holding must be worth this much. */
  minReasonUsdByChain: { 728126428: 20 } as Record<number, number>,
  /** Never send less than this per cover, in USD (an L2's data fee isn't in its gas price). */
  minUsd: { 8453: 0.01, 10: 0.01, 42161: 0.005, 137: 0.005, 43114: 0.01, 1: 0.02, 56: 0.005, 1990: 0.0002 } as Record<number, number>,
  /** Covers per chain per day, for everyone together. */
  dailyCapPerChain: 40,
  /** Covers per visitor (IP) per day. */
  perIpPerDay: 5,
  /** Alert when the fee-cover wallet holds fewer than this many covers on a chain. */
  floorCovers: 10,
} as const;
