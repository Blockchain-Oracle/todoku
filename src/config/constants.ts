/**
 * Every number Todoku runs on lives here (binding rule 10). Values an operator may tune at runtime are
 * seeded from these into the `config` table; the values in force are snapshotted onto each order.
 * Each value notes where it comes from.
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
  /** Refuse a quote when the QIEDEX price and QIE's oracle differ by more than this (oracle updated recently). */
  maxPriceDivergenceBps: 500,
  /** The oracle counts as recent for this long… */
  oracleFreshSeconds: 6 * 60 * 60,
  /** …then the allowed gap widens to this… */
  maxStaleDivergenceBps: 1_500,
  /** …and past this age the oracle is too old to judge a live price by (it has gone 41 h between rounds). */
  oracleIgnoreAfterSeconds: 72 * 60 * 60,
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

// ── Delivery: VTpass requery ladder ──────────────────────────────────
export const DELIVERY = {
  /** Delays between requeries, in seconds, after the first `pay` call. */
  requeryLadderSeconds: [5, 15, 60, 300] as const,
  /** After the ladder, requery at this interval until `needsReviewAfterSeconds`. */
  requeryEverySeconds: 15 * 60,
  /** Pending this long → needs_review (operator queue). */
  needsReviewAfterSeconds: 24 * 60 * 60,
  /** VTpass returns 019 for the same biller within 30 s; wait this long before re-dispatching. */
  sameBillerGapSeconds: 31,
  /**
   * A `019` ("likely duplicate") means VTpass refused that request and bought nothing (requery returns 019 for its
   * id). Its window is fuzzy in practice: the docs say 30 s; the sandbox refused repeats for up to ~4 min on
   * 2026-11-23 (two demo-line gifts at once settled after three refusals). So the order is sent again with a fresh
   * request id this often…
   */
  duplicateRetrySeconds: 60,
  /** …until this long after its first send; then it fails and the escrow refunds it. */
  duplicateRetryWindowSeconds: 15 * 60,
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
  /** Operators hear on Telegram (at most hourly) when the provider balance drops under this. */
  alertBelowNgn: 50_000,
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

// ── Pay screens ────────────────────────────────────────────────────────────────────────────
export const PAY = {
  /** Quick amounts on the airtime keypad, in naira (preset chips). */
  airtimePresetsNgn: [100, 200, 500, 1_000, 2_000] as const,
  /** A Nigerian mobile number has 11 digits in local form (0803 123 4567). */
  ngPhoneDigits: 11,
  /** Re-price this many seconds before a quote expires, so the Pay button never signs a dead quote. */
  requoteBeforeExpirySeconds: 5,
  /** QUSDC approvals cover this much more than the order, so a re-priced quote still fits (basis points). */
  approveBufferBps: 300,
  /**
   * VTpass sandbox simulation numbers: pending, unexpected response, no response,
   * timeout. Accepted only on test deployments.
   */
  vtpassSandboxNumbers: ["201000000000", "500000000000", "400000000000", "300000000000"] as const,
  /**
   * QIE kept back for the network fee when checking a balance (a payment or an approval costs well under 0.01 QIE
   * on QIE: "less than ₦1"). Paying in QIE needs the price plus this; paying in QUSDC needs this in QIE.
   */
  gasReserveQieWei: 10_000_000_000_000_000n,
} as const;

// ── Electricity, TV and exam PINs (S06, C2, C14) ─────────────────────────────────────────────────
export const BILLS = {
  /** Wait this long after the last keystroke before checking a meter, smartcard or JAMB profile. */
  verifyDebounceMs: 400,
  /** A successful check is reused for this long, so the quote doesn't ask VTpass again a second later. */
  verifyCacheSeconds: 5 * 60,
  /** Checks allowed per visitor (IP) per minute: a name lookup must not become a directory. */
  verifyPerMinute: 30,
  /** Quick amounts on the electricity keypad, in naira. */
  electricityPresetsNgn: [2_000, 5_000, 10_000, 20_000] as const,
  /** Prepaid meters have 11 or 13 digits; postpaid account numbers 10 to 13 (VTpass sandbox and DisCo samples). */
  meterDigits: { min: 10, max: 13 },
  prepaidMeterLengths: [11, 13] as const,
  /** Postpaid account numbers vary in length, so they are checked only after a longer pause in typing. */
  postpaidVerifyDebounceMs: 1_200,
  /** Quotes allowed per visitor per minute (each one checks the account with the biller). */
  quotesPerMinute: 30,
  /** DStv and GOtv smartcards / IUC numbers have 10 digits, StarTimes 11. */
  smartcardDigits: { min: 10, max: 11 },
  /** A JAMB profile code has 10 digits (sent by text after "NIN" to 55019). */
  jambProfileDigits: 10,
  /** Most WAEC result checker PINs in one order. */
  examMaxQuantity: 10,
  /**
   * VTpass sandbox accounts that verify and deliver (checked 2026-11-23). Offered as
   * one-tap "test" chips only where this deployment runs on the sandbox.
   */
  sandboxIds: {
    prepaidMeter: "1111111111111",
    postpaidMeter: "1010101010101",
    smartcard: "1212121212",
    jambProfile: "0123456789",
  },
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

// ── Rewards ───────────────────────────────────────────────────────────────────────────
export const REWARDS = {
  /**
   * Cashback is a share of what Todoku earns on the order (the provider's commission), so it can never cost more
   * than the order makes: 25% at 1×, up to 50% for a verified QIE ID.
   */
  cashbackShare: 0.25,
  /** Cashback multipliers by QIE ID tier. */
  tierMultiplier: { default: 1, paidId: 1.5, verified: 2 },
  /** Share of the business's revenue on a referred order paid to the referrer (Conta's 25% is the reference). */
  referralShare: 0.25,
  /** Most one order can earn, per reward, in naira. */
  perOrderMaxLocal: 500,
  /** Most one wallet can earn in a rolling 24 hours (cashback and referrals together), in naira. */
  perWalletDailyLocal: 2_000,
  /** The whole programme's budget for a rolling 24 hours, in naira. */
  programDailyLocal: 50_000,
  /**
   * The same caps in QIE, a hard ceiling whatever the price does (at ~₦230 per QIE: ₦2,000 ≈ 9 QIE, ₦50,000 ≈ 220).
   */
  perWalletDailyQie: 15,
  programDailyQie: 400,
  /** Rewards are priced from the median QIE price over this window (or the live price, if it gives fewer QIE). */
  priceWindowMinutes: 30,
  /** A referral pays on the friend's orders for this long after they joined. */
  referralWindowDays: 180,
  /** A payout that fails this many times stops retrying and waits for an operator. */
  payoutMaxAttempts: 5,
  /** `.qie` invite names looked up with QIE ID per minute, server-wide (its API allows 30 per minute per IP). */
  nameLookupsPerMinute: 10,
  /** A wallet's rewards are sent together once they add up to this much QIE (gas is ~0.00003 QIE). */
  minPayoutQie: 0.001,
  /** QIE the rewards wallet keeps back for its own gas. */
  gasReserveQie: 0.05,
  /** Referral codes: length and alphabet (no 0/O or 1/I/L to misread). */
  refCodeLength: 7,
  refCodeAlphabet: "abcdefghjkmnpqrstuvwxyz23456789",
  /** How long a referral link is remembered on the device before the first payment. */
  refRememberDays: 30,
  /** Gas drip for a first-time drop claimer, in QIE. */
  gasDripQie: 0.01,
} as const;

// ── Drops (C13, D36–D38) ─────────────────────────────────────────────────────────────────────────
export const DROP = {
  /** Airtime per claim, in naira (data drops use the chosen plan's price). */
  minPerClaimLocal: 50,
  maxPerClaimLocal: 5_000,
  minClaims: 1,
  maxClaims: 500,
  /** How long a drop runs. Short on purpose: the per-claim price is fixed at funding. */
  minHours: 1,
  maxDays: 7,
  /** The run lengths the New drop screen offers (the server accepts any length from minHours to maxDays). */
  offeredHours: [6, 24, 72, 168],
  titleMax: 40,
  messageMax: 140,
  /** A claim signature is good for this long after it was made. */
  claimTtlSeconds: 600,
  /** Claims one network address may try per ten minutes (and one wallet per minute). */
  claimsPerIpPerTenMinutes: 12,
  /** A claim's order expires if the operator's claim never lands; no claim is sent this close to it. */
  claimOrderTtlSeconds: 3_600,
  claimSendMarginSeconds: 600,
} as const;

/** EIP-712 domain and type the claimer signs: proof of the wallet and the number, no gas, no money moves. */
export const DROP_CLAIM_TYPES = {
  DropClaim: [
    { name: "drop", type: "string" },
    { name: "phone", type: "string" },
    { name: "wallet", type: "address" },
    { name: "issuedAt", type: "uint256" },
  ],
} as const;

// ── Agent and shop mode (C10, D9, D32–D34) ───────────────────────────────────────────────────────
export const AGENT = {
  /**
   * The agent price: the face value minus this share of what Todoku earns on the line (the provider's commission),
   * e.g. ₦1,000 MTN airtime at 3% → ₦15 off. Agent sales earn no cashback: the discount is the agent's share.
   */
  discountShare: 0.5,
  /** Share of the commission a shop earns on orders people place through its storefront link (`/a/<name>`). */
  shopShare: 0.25,
  /** How long "Buy through this shop" sticks to a device. */
  shopRememberDays: 7,
  /** The dashboard warns when the wallet can sell less than this much more, in naira. */
  lowBalanceLocal: 5_000,
  /** Lengths of what an agent types. */
  shopNameMax: 40,
  areaMax: 40,
  customerLabelMax: 40,
  /** Storefront handles: `/a/<handle>`. */
  handlePattern: /^[a-z0-9][a-z0-9-]{1,30}[a-z0-9]$/,
  /** Receipt printers: paper widths in millimetres. */
  printWidthsMm: [58, 80] as const,
  /** Days in the dashboard's daily summary. */
  summaryDays: 14,
  /** Recent sales on the dashboard. */
  recentSales: 10,
  /** Paid QIE ID names are checked on chain: `Metadata.isPaid(keccak256("qie" + label))`. */
  qieIdMetadata: "0xCFBcBCA93c607590b211c81C7DBcdbd7eD6CC6ED",
} as const;

// ── History and saved recipients (C7) ────────────────────────────────────────────────────────────
export const HISTORY = {
  /** Orders per page in the history list (infinite scroll). */
  pageSize: 20,
  /** Most recent orders on Home. */
  homeRecent: 3,
  /** Most rows in one CSV export. */
  csvMaxRows: 5_000,
} as const;

export const BENEFICIARIES = {
  /** Saved recipients per wallet. */
  maxPerWallet: 20,
  /** Longest label, in characters. */
  labelMax: 24,
} as const;

// ── Public scorecard (C9, D14) ───────────────────────────────────────────────────────────────────
export const SCORECARD = {
  /** The page's numbers are recomputed at most this often. */
  revalidateSeconds: 60,
  /** Days in the trend chart. */
  trendDays: 30,
} as const;

// ── Naira rate feed on QIE (C18, add-on 10) ──────────────────────────────────────────────────────
export const FEED = {
  /** `FiatRateFeed` answers carry 8 decimals: US dollars per 1 naira × 1e8. */
  decimals: 8,
  /** Publish a new round when the rate moved more than this since the last one (basis points). */
  deviationBps: 50,
  /** …or when the last round is this old. */
  heartbeatSeconds: 6 * 60 * 60,
} as const;

// ── Try it from anywhere ──────────────────────────────────────────────────────────────
export const DEMO_LINE = {
  /** A gift to the Todoku demo line is always this much airtime. */
  amountLocal: 100,
  /** VTpass sandbox numbers offered on test deployments, by outcome. */
  sandboxOutcomes: [
    { number: "08011111111", label: "Always delivers" },
    { number: "201000000000", label: "Stays pending" },
    { number: "500000000000", label: "Always fails" },
  ] as const,
} as const;

// ── Borrow to pay on QIELend ─────────────────────────────────────────────────────────
// ── Your first bill is on us (S3) ────────────────────────────────────────────────────────────────
export const TRIAL = {
  /** The free bill: this much airtime, to the demo line (Test mode) or the person's own number (live). */
  amountLocal: 100,
  /** Free bills from one internet address a day (a judging room shares one address). */
  perIpPerDay: 30,
  /** Free bills a day across everyone (Abu, 29 Nov). */
  perDay: 100,
  /** Alert the ops chat when the welcome wallet holds less than this (wei: 2 QIE ≈ 4 free bills). */
  lowFloatWei: 2_000_000_000_000_000_000n,
} as const;

// ── Pay by sending QIE to the bill's own address (S4) ──────────────────────────────────────────
export const INBOX = {
  /** How long a bill's address holds its price (the escrow quote is signed for this long). */
  holdSeconds: 30 * 60,
  /** Ask for this much more QIE than today's swap needs, so a small price move still pays; the rest comes back. */
  bufferBps: 300,
  /** The watcher looks at every open address this often (twice inside each one-minute job). */
  watchEverySeconds: 30,
  /** New addresses from one visitor in ten minutes. */
  perIpPerTenMinutes: 10,
} as const;

// ── Pay-for-me links ──
export const PAY_LINK = {
  /** How long a link can be paid. */
  ttlHours: 72,
  /** The asker's note to the payer. */
  noteMax: 80,
  /** Links made from one visitor in ten minutes. */
  perIpPerTenMinutes: 10,
} as const;

// ── Telegram ──
export const TELEGRAM = {
  /** How long a "Connect Telegram" code works. */
  codeTtlMinutes: 10,
  /** Notices wait this long after an order moves, so the change has surely committed. */
  notifyDelaySeconds: 3,
  /** A TV bouquet is reminded this many days before its due date. */
  tvRemindDaysBefore: 3,
  /** A data plan is reminded this many hours before it runs out. */
  planRemindHoursBefore: 24,
  /** "Remind me" choices, in days. */
  remindChoicesDays: [3, 7, 30],
  /** Orders listed by /orders. */
  recentOrders: 5,
  /** Open pay links offered when someone types the bot's name in a chat. */
  inlineLinks: 10,
  /** A reminder that fails this many times is dropped. */
  reminderAttempts: 5,
} as const;

// ── Agent endpoint ──
export const MCP = {
  /**
   * MCP requests per minute from one IP. Hosted chat apps (claude.ai, ChatGPT) call from shared IPs, and each open
   * bill card checks its status every few seconds, so this is set for a crowd, not a person.
   */
  requestsPerMinute: 300,
  /** Provider name checks per minute from one caller. */
  verifyPerMinute: 10,
  /** Quotes (pay links or wallet transactions) per minute from one caller. */
  quotesPerMinute: 10,
  /** Wallet quotes per minute naming one payer: a quote holds that wallet's daily cap while it lives. */
  quotesPerPayerPerMinute: 2,
  /** Quotes and provider name checks per minute through MCP from everyone together. */
  quotesPerMinuteAll: 60,
  verifyPerMinuteAll: 60,
  /** Plans listed for one service. */
  plansShown: 60,
  /** MCP requests per minute from one signed-in wallet (its own bucket, whatever IP the host calls from). */
  requestsPerWalletPerMinute: 120,
  /** Status checks per minute from one caller (open cards poll them), counted apart from everything else. */
  statusChecksPerMinute: 600,
  /** Everything from one IP per minute, before any token lookup or body read. */
  ipCeilingPerMinute: 1_500,
  /** Orders `my_orders` returns at most. */
  myOrdersMax: 20,
  /**
   * The card's own calls, counted per pay link (the card holds that link's edit key) instead of per caller: hosted
   * chat apps share a few IPs, so a per-IP bucket made one person's edits block everyone's. Live price previews are
   * cheap (no provider call); name checks reach VTpass, so they have their own smaller bucket per link.
   */
  editsPerLinkPerMinute: 20,
  pricesPerLinkPerMinute: 90,
  /** The card's "Pay from your wallet": prices for one pay link per minute (each holds the payer's cap a minute). */
  cardPaysPerLinkPerMinute: 6,
  /** The card's "Send QIE to its address": fresh addresses for one pay link in ten minutes. */
  cardAddressesPerLinkPerTenMinutes: 4,
  /** The card's "I've paid" reports per order per minute (a hash is only read from the chain, never trusted). */
  cardReportsPerOrderPerMinute: 10,
  verifiesPerLinkPerMinute: 12,
} as const;

// ── Fonbnk: airtime outside Nigeria, paid from Todoku's Fonbnk USD merchant balance ──
export const FONBNK = {
  /** Fonbnk answers slowly at times; a slow call is a pending order, never a failed one. */
  requestTimeoutMs: 30_000,
  /** Order limits per carrier are read live and kept this long. */
  limitsCacheSeconds: 10 * 60,
  /** How long a Fonbnk price is trusted when pricing a Todoku quote (Fonbnk's own quote lasts longer). */
  priceCacheSeconds: 60,
  /**
   * Our merchant balance pays the deposit, so a deposit that ends cancelled, expired or invalid won't come back by
   * itself; after this long the order counts as failed and the escrow refunds the payer.
   */
  deadEndFailAfterSeconds: 30 * 60,
  /** An order still waiting for our confirmation this long after creation gets confirmed by the status check. */
  confirmAfterSeconds: 15,
  /** Keep this much USD in the merchant balance above an order before quoting it (or this share of it). */
  minBufferUsd: 5,
  bufferShare: 0.1,
  /** Sandbox only: a number ending in these digits makes Fonbnk fail the payout, so the refund path can be walked. */
  sandboxFailSuffix: "000000",
  /** A pricing hiccup before anything is sent: try the order again after this long. */
  retryAfterSeconds: 60,
  /** Tell the operators when the merchant balance drops below this (USD). */
  alertBelowUsd: 20,
} as const;

// ── Agent sign-in (OAuth for the MCP endpoint, S13b) ──
export const OAUTH = {
  /** The one scope: see this wallet's orders and saved numbers, and make pay links in its name. Never spending. */
  scope: "account",
  /** Time to finish signing in on the page. */
  requestTtlSeconds: 10 * 60,
  /** Time for the app to collect its code after the wallet signs. */
  codeTtlSeconds: 60,
  accessTtlSeconds: 60 * 60,
  refreshTtlSeconds: 30 * 24 * 60 * 60,
  /**
   * Hosts whose client metadata documents we fetch, matched exactly (Claude, Claude Code, ChatGPT and Codex publish
   * theirs there). Each group is one company: an app's codes may only go back to its own group's sites, or to the
   * user's own computer.
   */
  cimdHostGroups: [
    ["claude.ai", "claude.com"],
    ["chatgpt.com"],
  ],
  /** Limits on fetching a client metadata document. */
  cimdMaxBytes: 5_120,
  cimdTimeoutMs: 5_000,
  /** Refetch a cached client metadata document after this long. */
  cimdCacheSeconds: 24 * 60 * 60,
  /** A refresh token used again within this long of its first use is a race between two calls, not a leak. */
  refreshReuseGraceSeconds: 30,
  /** Registered apps that never connected anyone are forgotten after this long. */
  unusedClientDays: 30,
  /** New dynamically registered clients per IP per hour. */
  registrationsPerIpPerHour: 10,
  /** Sign-in page and token calls per IP per minute. */
  requestsPerIpPerMinute: 60,
} as const;

export const LOAN = {
  /**
   * Health the plan aims for when it works out how much QIE to supply: (collateral × collateral factor) over what is
   * owed. QIELend can liquidate under 1; at 2 the QIE price can halve before that happens.
   */
  targetHealth: 2,
  /** A plan that would leave the loan under this health is refused. */
  minHealth: 1.5,
  /** Health shown when the wallet's other collateral would cover the loan even if QIE went to zero. */
  healthCap: 99,
  /** Borrow this much more than the bill needs (basis points), so a re-priced quote still fits. */
  borrowBufferBps: 100,
  /** Borrowed QUSDC is rounded up to this many micro-QUSDC (0.01 QUSDC). */
  borrowStepMicro: 10_000n,
  /** Supplied QIE is rounded up to this many wei (0.01 QIE). */
  supplyStepWei: 10_000_000_000_000_000n,
  /** The QIE price QIELend uses counts as stale after this many seconds (its feed has been seen 10 h old). */
  staleFeedSeconds: 3_600,
  /** QIE left in the wallet for the network fees of the loan steps and the payment, in wei (0.05 QIE). */
  gasReserveWei: 50_000_000_000_000_000n,
  /** QIELend's rate model (WhitePaperInterestRateModel.blocksPerYear, read 2026-11-24): APR = rate per block × this. */
  blocksPerYear: 8_520_000,
  /** Market reads (price, pool, rate, pauses) are cached this long on the server. */
  marketCacheSeconds: 30,
  /** QIELend's own app: the loan's health lives at /portfolio, repaying at /repay. */
  appUrl: "https://www.qielend.qie.digital",
  /** A borrow can be attached to an order when it landed at most this long before the order was quoted. */
  attachWindowSeconds: 7_200,
} as const;

// ── Links ────────────────────────────────────────────────────────────────────────────────────────
export const LINKS = {
  /** Pay-for-me links expire after this many hours. */
  payForMeTtlHours: 72,
} as const;
