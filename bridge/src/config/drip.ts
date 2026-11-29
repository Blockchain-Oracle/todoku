/**
 * Fee cover rules (context/bridge/fidelity/graph.md "Drip rules"; amounts measured 2026-11-29: a BNB Chain burn costs
 * about $0.0014 in gas, an Ethereum burn about $0.0044).
 */
export const DRIP = {
  /** The WQIE a fill delivered must be worth at least this before we cover the burn's gas. */
  minReasonUsd: 2,
  /** Gas to send: the step's gas × live price × this margin. */
  margin: 1.5,
  /** Never send more than this per cover, in USD. */
  maxUsd: { 56: 0.05, 1: 0.25, 1990: 0.01 } as Record<number, number>,
  /** Covers per chain per day, for everyone together. */
  dailyCapPerChain: 40,
  /** Covers per visitor (IP) per day. */
  perIpPerDay: 5,
  /** Alert when the fee-cover wallet holds fewer than this many covers on a chain. */
  floorCovers: 10,
} as const;
