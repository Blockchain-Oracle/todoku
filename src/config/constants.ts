/**
 * Every number Todoku runs on lives here (binding rule 10). Values an operator may tune at runtime are
 * seeded from these into the `config` table; the values in force are snapshotted onto each order.
 * Sources: context/build/product-map/README.md (decisions D1–D27) and the research sheets.
 */

export const APP_NAME = "Todoku" as const;

/** QUSDC has 6 decimals. Amounts on chain are integers in micro-QUSDC. */
export const QUSDC_DECIMALS = 6 as const;

// ── Orders and limits (D5) ────────────────────────────────────────────────────────────────────────
export const LIMITS = {
  /** Largest single order, in QUSDC. Swap cost stays under ~2.5% at this size (03-money-on-qie.md §3). */
  maxOrderQusdc: 100,
  /** Rolling 24 h spend per wallet, in QUSDC. */
  dailyPerWalletQusdc: 300,
  /** Rolling 24 h spend per KYC-verified wallet (keyless QIE ID check). */
  dailyPerVerifiedWalletQusdc: 1_000,
  /** Agent bulk sale: most lines in one payment. */
  maxBulkLines: 20,
} as const;

// ── Quotes ───────────────────────────────────────────────────────────────────────────────────────
export const QUOTE = {
  /** How long a signed quote stays payable. */
  ttlSeconds: 60,
  /** Slippage allowed on the QIE → QUSDC exact-out swap (maxAmountIn), in basis points. */
  swapSlippageBps: 100,
  /** Refuse a quote when the QIEDEX price and the reference price differ by more than this. */
  maxPriceDivergenceBps: 500,
  /** Cache for the naira rate (D6). */
  rateCacheSeconds: 60,
  /** Margin over the reference NGN/USD rate, in basis points. */
  rateMarginBps: 100,
  /** Grace after quote expiry before an unpaid order is marked expired (the indexer must pass it). */
  expiryGraceSeconds: 120,
} as const;

// ── Escrow (D1, D2, D24) ─────────────────────────────────────────────────────────────────────────
export const ESCROW = {
  /** Production reclaim window. The live value is always read from the contract. */
  productionReclaimSeconds: 24 * 60 * 60,
  /** Staging escrow reclaim window, so the self-reclaim path can be demoed. */
  stagingReclaimSeconds: 10 * 60,
} as const;

// ── Delivery: VTpass requery ladder (rails-integration.md §1.7) ──────────────────────────────────
export const DELIVERY = {
  /** Delays between requeries, in seconds, after the first `pay` call. */
  requeryLadderSeconds: [5, 15, 60, 300] as const,
  /** After the ladder, requery at this interval until `needsReviewAfterSeconds`. */
  requeryEverySeconds: 15 * 60,
  /** Pending this long → needs_review (operator queue). */
  needsReviewAfterSeconds: 24 * 60 * 60,
  /** VTpass returns 019 for the same biller within 30 s; wait this long before re-dispatching. */
  sameBillerGapSeconds: 31,
  /** Late-outcome audit window for released orders (reversed after delivered). */
  lateOutcomeAuditHours: 72,
} as const;

/**
 * Refund reason codes written on chain with `refund(orderId, reason)` (events carry codes, never details).
 * The receipt and the docs map each code to plain words.
 */
export const REFUND_REASON = {
  /** The provider said the purchase failed or was not processed. */
  providerFailed: 1,
  /** The provider reversed the purchase back to our wallet. */
  providerReversed: 2,
  /** The provider has no record of the purchase after its day ended. */
  notDelivered: 3,
  /** We could not send the purchase (provider unavailable, paused, float empty, not configured). */
  providerUnavailable: 4,
  /** Refunded by an operator from the needs-review queue. */
  operator: 5,
} as const;

// ── Background work: when the sweep treats an order as stuck ─────────────────────────────────────
export const SWEEP = {
  /** Held this long with no delivery → send the vend job again. */
  heldWithoutDeliverySeconds: 60,
  /** Delivered / failed this long without a settlement transaction → send release / refund again. */
  unsettledSeconds: 90,
  /** A requery this overdue → send it again. */
  overdueRequerySeconds: 60,
} as const;

// ── Float circuit breaker (D8) ───────────────────────────────────────────────────────────────────
export const FLOAT = {
  /** Keep at least this much naira free above the order. */
  minBufferNgn: 20_000,
  /** …or this share of the order, whichever is larger. */
  bufferShare: 0.1,
} as const;

// ── Chain and worker ─────────────────────────────────────────────────────────────────────────────
export const CHAIN = {
  /** QIE blocks arrive about every 3.6 s; finality is instant. */
  blockTimeSeconds: 3.6,
  /** eth_getLogs is limited to 10,000 blocks; stay under it. */
  logWindowBlocks: 9_000,
  /** Indexer loop interval. */
  indexerIntervalMs: 4_000,
  /** Every tx pays at least half its gas limit, so limits stay tight: estimate × this. */
  gasLimitMultiplier: 1.2,
  /** Fee caps for backend transactions (base fee is pinned at 1 gwei on QIE). */
  maxFeePerGasGwei: 2,
  maxPriorityFeePerGasGwei: 0.125,
  /** Client-side receipt polling. */
  receiptPollMs: 1_000,
} as const;

export const WORKER = {
  /** The worker writes a heartbeat row this often; health checks read its age. */
  heartbeatIntervalMs: 30_000,
  /** The worker is considered down when its last heartbeat is older than this. */
  heartbeatStaleSeconds: 180,
} as const;

// ── Pay screens (S04) ────────────────────────────────────────────────────────────────────────────
export const PAY = {
  /** Quick amounts on the airtime keypad, in naira (preset chips, Refero flow 11104). */
  airtimePresetsNgn: [100, 200, 500, 1_000, 2_000] as const,
  /** A Nigerian mobile number has 11 digits in local form (0803 123 4567). */
  ngPhoneDigits: 11,
  /** Re-price this many seconds before a quote expires, so the Pay button never signs a dead quote. */
  requoteBeforeExpirySeconds: 5,
  /** QUSDC approvals cover this much more than the order, so a re-priced quote still fits (basis points). */
  approveBufferBps: 300,
  /**
   * VTpass sandbox simulation numbers (rails-integration.md §1.8): pending, unexpected response, no response,
   * timeout. Accepted only on test deployments.
   */
  vtpassSandboxNumbers: ["201000000000", "500000000000", "400000000000", "300000000000"] as const,
} as const;

// ── Wallet sign-in (SIWE, EIP-4361) ──────────────────────────────────────────────────────────────
export const SESSION = {
  cookieName: "todoku_session",
  /** How long a signed-in session lasts before the wallet signs again. */
  ttlSeconds: 7 * 24 * 60 * 60,
  /** A sign-in message older than this is refused, even with a valid signature. */
  messageMaxAgeSeconds: 10 * 60,
} as const;

// ── Client polling ───────────────────────────────────────────────────────────────────────────────
export const POLLING = {
  /** Order status poll while not terminal. */
  orderStatusMs: 2_000,
} as const;

// ── Rewards (D10, C21) ───────────────────────────────────────────────────────────────────────────
export const REWARDS = {
  /** Cashback multipliers by QIE ID tier. */
  tierMultiplier: { default: 1, paidId: 1.5, verified: 2 },
  /** Share of the business's revenue on a referred order paid to the referrer. */
  referralShare: 0.25,
  /** Gas drip for a first-time drop claimer, in QIE. */
  gasDripQie: 0.01,
} as const;

// ── Links ────────────────────────────────────────────────────────────────────────────────────────
export const LINKS = {
  /** Pay-for-me links expire after this many hours (C16). */
  payForMeTtlHours: 72,
} as const;
