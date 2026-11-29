/**
 * Gas per signing step, in gas units (measured on mainnet 2026-11-29 from Abu's walks and the contracts' own
 * receipts; context/bridge/fidelity/flows.md "gas per signing chain"). The live gas price × these, with a margin,
 * answers "does this person hold enough to sign here?" on every chain a route touches.
 */
export const GAS = {
  /** Relay's approve + deposit on the source chain (an ERC-20 approve ~46k, Relay's deposit ~110k). */
  relaySource: 180_000n,
  /** A native deposit into Relay (no approve). */
  relayNative: 60_000n,
  /** The user's release (burn) on QIE's lane, per lane. */
  laneBurn: { bsc: 52_000n, eth: 65_000n },
  /** One step on QIE. */
  qie: { wrap: 50_000n, unwrap: 50_000n, dex: 260_000n, "qusdc-mint": 170_000n, "qusdc-redeem": 120_000n, send: 60_000n, bridge: 120_000n },
  /** What we ask for: the step's gas × price × this (prices move between quote and signature). */
  margin: 1.5,
} as const;

/**
 * The steps a fee cover can pay for, and their gas. A cover is once per address per chain per day, so the browser
 * asks for every step this route signs on that chain at once; the server adds them up (never the browser's numbers).
 */
export const COVER_UNITS = {
  /** Relay's approve + deposit. */
  source: GAS.relaySource,
  /** An approve + lock into QIE's bridge (USDC/USDT on Ethereum). */
  lock: 210_000n,
  /** The release on BNB Chain or Ethereum. */
  burn: GAS.laneBurn.eth,
  "qie-bridge": GAS.qie.bridge,
  dex: GAS.qie.dex + 46_000n,
  wrap: GAS.qie.wrap,
  unwrap: GAS.qie.unwrap,
  "qusdc-mint": GAS.qie["qusdc-mint"] + 46_000n,
  "qusdc-redeem": GAS.qie["qusdc-redeem"],
  /** Forwarding what landed to someone else. */
  send: GAS.qie.send,
} as const;

export type CoverStep = keyof typeof COVER_UNITS;

export const coverUnits = (steps: readonly CoverStep[]) => steps.reduce((sum, s) => sum + COVER_UNITS[s], 0n);

/** Native QIE kept back for gas on QIE when QIE itself is the input (QIE gas is ~1 gwei: a swap costs ~0.0003 QIE). */
export const QIE_KEEP_WEI = 10_000_000_000_000_000n; // 0.01 QIE

/**
 * USDC with EIP-3009 (receiveWithAuthorization): Relay pays the origin gas when the quote asks `usePermit`, and the
 * user signs one message instead of approve + deposit. Probed live on every chain below on 2026-11-29 (one
 * `authorize1` EIP-712 step, origin gas $0, relayer $0.07–0.15). USDC on BNB Chain is Binance-Peg (no EIP-3009).
 */
export const GASLESS_USDC: Record<number, string> = {
  1: "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48",
  8453: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913",
  42161: "0xaf88d065e77c8cc2239327c5edb3a432268e5831",
  10: "0x0b2c639c533813f4aa9d7837caf62653d097ff85",
  137: "0x3c499c542cef5e3811e1192ce70d8cc03d5c3359",
  43114: "0xb97ef9ef8734c71904d8002f8b6bc66dd9c48a6e",
};

export const isGaslessUsdc = (chainId: number, address: string) => GASLESS_USDC[chainId] === address.toLowerCase();

/**
 * Fee cover on Solana and Tron (revamp R4), in the chain's base units: what a token sender there needs for one route's
 * signatures. Solana: fee + priority + a token account's rent (0.003 SOL). Tron: energy for USDT approve + deposit
 * burned as TRX (about 100k energy at 100 sun, plus bandwidth: 25 TRX). TON needs none: Relay takes native TON only,
 * and a native input keeps its own fee.
 */
export const VM_COVER_NEED: Record<number, bigint> = {
  792703809: 3_000_000n, // lamports
  728126428: 25_000_000n, // sun
};
