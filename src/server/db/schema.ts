import { sql } from "drizzle-orm";
import {
  bigint,
  bigserial,
  boolean,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const updatedAt = () => timestamp("updated_at", { withTimezone: true }).notNull().defaultNow();

// ── System ─────────────────────────────────────────────────────────────────────────────────────

/** Liveness rows written by long-running processes (the worker). */
export const systemHeartbeat = pgTable("system_heartbeat", {
  process: text("process").primaryKey(),
  beatAt: timestamp("beat_at", { withTimezone: true }).notNull().defaultNow(),
  detail: jsonb("detail"),
});

/** Operator-tunable settings, seeded from src/config/constants.ts. */
export const appConfig = pgTable("app_config", {
  key: text("key").primaryKey(),
  value: jsonb("value").notNull(),
  updatedAt: updatedAt(),
});

/**
 * Kill switches, checked by the one order service every surface uses. Keys look like `global`,
 * `service:ng-power-ikedc`, `kind:electricity`, `provider:vtpass`, `surface:mcp`, `asset:QIE`, `vend_pause`.
 */
export const killSwitches = pgTable("kill_switches", {
  key: text("key").primaryKey(),
  enabled: boolean("enabled").notNull().default(false),
  reason: text("reason"),
  /** Set by the system (float breaker, solvency) rather than an operator. */
  automatic: boolean("automatic").notNull().default(false),
  updatedAt: updatedAt(),
});

/** Last known provider balance (the float circuit breaker, D8). */
export const providerFloat = pgTable("provider_float", {
  provider: text("provider").primaryKey(),
  balanceLocal: numeric("balance_local", { precision: 16, scale: 2 }).notNull(),
  currency: text("currency").notNull(),
  checkedAt: timestamp("checked_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Local-currency / USD reference rates (D6), one row per refresh. */
export const rateSnapshots = pgTable(
  "rate_snapshots",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    currency: text("currency").notNull(),
    /** Local currency units per 1 USD, before our margin. */
    localPerUsd: numeric("local_per_usd", { precision: 18, scale: 6 }).notNull(),
    marginBps: integer("margin_bps").notNull(),
    source: text("source").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("rate_snapshots_currency_created_idx").on(t.currency, t.createdAt)],
);

// ── Wallets ────────────────────────────────────────────────────────────────────────────────────

export const wallets = pgTable("wallets", {
  address: text("address").primaryKey(),
  qieName: text("qie_name"),
  isPaidId: boolean("is_paid_id").notNull().default(false),
  verifiedUntil: timestamp("verified_until", { withTimezone: true }),
  identityCheckedAt: timestamp("identity_checked_at", { withTimezone: true }),
  /** Who invited this wallet: set once, on its first released order, never changed. */
  referrer: text("referrer"),
  referredAt: timestamp("referred_at", { withTimezone: true }),
  /** This wallet's own invite code (`/?ref=<code>`), made the first time it opens Rewards. */
  refCode: text("ref_code").unique(),
  firstSeenAt: createdAt(),
});

// ── Orders ─────────────────────────────────────────────────────────────────────────────────────

export const orders = pgTable(
  "orders",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** bytes32 order id used in the escrow (random, never derived from user data). */
    chainOrderId: text("chain_order_id").notNull(),
    /** Unguessable slug for the public receipt `/r/<slug>`. */
    receiptSlug: text("receipt_slug").notNull(),
    escrowAddress: text("escrow_address").notNull(),
    payer: text("payer").notNull(),
    surface: text("surface").notNull(),
    status: text("status").notNull().default("quoted"),

    country: text("country").notNull(),
    serviceId: text("service_id").notNull(),
    kind: text("kind").notNull(),
    provider: text("provider").notNull(),
    providerServiceId: text("provider_service_id").notNull(),
    variationCode: text("variation_code"),
    variationName: text("variation_name"),
    subscriptionType: text("subscription_type"),
    meterType: text("meter_type"),
    quantity: integer("quantity"),

    /** AES-GCM ciphertext of the recipient (phone, meter, smartcard). */
    recipientEnc: text("recipient_enc").notNull(),
    /** HMAC of the recipient, for duplicate and cap checks without decrypting. */
    recipientHash: text("recipient_hash").notNull(),
    recipientLast4: text("recipient_last4").notNull(),
    /** "Adaeze O." style masked holder name from verify-before-pay. */
    holderMasked: text("holder_masked"),
    /** Phone VTpass records for the order (SMS); encrypted. */
    contactPhoneEnc: text("contact_phone_enc"),

    amountLocal: numeric("amount_local", { precision: 14, scale: 2 }).notNull(),
    currency: text("currency").notNull(),
    /** Micro-QUSDC (6 decimals) the escrow holds for this order. */
    amountQusdc: bigint("amount_qusdc", { mode: "bigint" }).notNull(),
    feeLocal: numeric("fee_local", { precision: 14, scale: 2 }).notNull().default("0"),
    discountLocal: numeric("discount_local", { precision: 14, scale: 2 }).notNull().default("0"),
    rateSnapshotId: bigint("rate_snapshot_id", { mode: "number" }),
    /** Every limit, fee and rate in force when quoted (binding rule 10). */
    terms: jsonb("terms").notNull(),

    quoteExpiresAt: timestamp("quote_expires_at", { withTimezone: true }).notNull(),
    quoteSignature: text("quote_signature").notNull(),

    asset: text("asset"),
    payTxHash: text("pay_tx_hash"),
    /** Borrow to pay: the QIELend borrow that funded this payment, and what it borrowed (micro-QUSDC). */
    loanTxHash: text("loan_tx_hash"),
    loanAmountQusdc: bigint("loan_amount_qusdc", { mode: "bigint" }),
    qieSpentWei: numeric("qie_spent_wei", { precision: 38, scale: 0 }),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    deliveredAt: timestamp("delivered_at", { withTimezone: true }),
    settledTxHash: text("settled_tx_hash"),
    settledAt: timestamp("settled_at", { withTimezone: true }),
    failureReason: text("failure_reason"),

    /** Lines of one bulk sale share a batch: one quote, one payment, a status per line. */
    batchId: uuid("batch_id"),
    /** The selling agent's wallet, on an agent sale (the payer). */
    agentId: text("agent_id"),
    /** An agent's own note of who the sale was for ("Mama Ngozi"); encrypted, shown only to the agent. */
    customerLabelEnc: text("customer_label_enc"),
    /** The shop whose storefront link the payer came through (`/a/<handle>`); it earns a share on release. */
    viaShop: text("via_shop"),
    dropId: text("drop_id"),
    /** A drop claim's claimer: the payer is the drop's funder (the pot), the claimer is who it's for. */
    claimer: text("claimer"),
    payLinkId: text("pay_link_id"),
    /**
     * The person the order belongs to when the payer is not their own wallet: a bill paid by sending QIE to its
     * inbox (the payer is the inbox contract; the owner is the refund address). History, secrets and rewards follow
     * `owner ?? payer`.
     */
    owner: text("owner"),

    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("orders_chain_order_id_uidx").on(t.escrowAddress, t.chainOrderId),
    uniqueIndex("orders_receipt_slug_uidx").on(t.receiptSlug),
    index("orders_payer_created_idx").on(t.payer, t.createdAt),
    index("orders_status_idx").on(t.status),
    index("orders_recipient_hash_idx").on(t.recipientHash, t.createdAt),
    index("orders_agent_created_idx").on(t.agentId, t.createdAt),
    index("orders_batch_idx").on(t.batchId),
    index("orders_via_shop_idx").on(t.viaShop, t.createdAt),
    index("orders_drop_idx").on(t.dropId, t.createdAt),
    index("orders_claimer_idx").on(t.claimer, t.createdAt),
    index("orders_pay_link_idx").on(t.payLinkId),
    index("orders_owner_idx").on(t.owner, t.createdAt),
  ],
);

export const orderEvents = pgTable(
  "order_events",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id),
    fromStatus: text("from_status"),
    toStatus: text("to_status").notNull(),
    actor: text("actor").notNull(),
    detail: jsonb("detail"),
    at: createdAt(),
  },
  (t) => [index("order_events_order_idx").on(t.orderId, t.at)],
);

/**
 * One row per provider purchase attempt. The request id is frozen once dispatched. An order has more than one row
 * only when VTpass refused an attempt as a likely duplicate (`outcome = 'refused'`) and it was sent again.
 */
export const deliveries = pgTable(
  "deliveries",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id),
    provider: text("provider").notNull(),
    requestId: text("request_id").notNull(),
    dispatchedAt: timestamp("dispatched_at", { withTimezone: true }),
    lastCode: text("last_code"),
    innerStatus: text("inner_status"),
    outcome: text("outcome"),
    providerTransactionId: text("provider_transaction_id"),
    /**
     * AES-GCM ciphertext of the delivery vault (JSON: token, key-change codes, PIN cards). Rows from before S06 hold
     * the bare token instead.
     */
    secretEnc: text("secret_enc"),
    units: text("units"),
    /** Receipt details that are not secret: units, debt taken, tariff, the DisCo's reference. */
    details: jsonb("details"),
    attempts: integer("attempts").notNull().default(0),
    nextRequeryAt: timestamp("next_requery_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("deliveries_request_id_uidx").on(t.provider, t.requestId),
    index("deliveries_order_idx").on(t.orderId),
    // At most one purchase per order that VTpass did not refuse as a 019 duplicate: never two live buys.
    uniqueIndex("deliveries_one_live_per_order_uidx")
      .on(t.orderId)
      .where(sql`${t.outcome} is distinct from 'refused'`),
  ],
);

export const refunds = pgTable("refunds", {
  orderId: uuid("order_id")
    .primaryKey()
    .references(() => orders.id),
  kind: text("kind").notNull(), // auto | reclaim | treasury | pot
  reason: text("reason"),
  txHash: text("tx_hash"),
  createdAt: createdAt(),
});

// ── Chain ──────────────────────────────────────────────────────────────────────────────────────

export const chainCursors = pgTable("chain_cursors", {
  key: text("key").primaryKey(),
  blockNumber: bigint("block_number", { mode: "bigint" }).notNull(),
  blockHash: text("block_hash"),
  updatedAt: updatedAt(),
});

export const chainEvents = pgTable(
  "chain_events",
  {
    txHash: text("tx_hash").notNull(),
    logIndex: integer("log_index").notNull(),
    blockNumber: bigint("block_number", { mode: "bigint" }).notNull(),
    blockHash: text("block_hash").notNull(),
    address: text("address").notNull(),
    eventName: text("event_name").notNull(),
    args: jsonb("args").notNull(),
    processedAt: timestamp("processed_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.txHash, t.logIndex] }), index("chain_events_unprocessed_idx").on(t.processedAt)],
);

/** Every transaction the backend signs: persisted before broadcast, rebroadcast after a crash. */
export const chainTxs = pgTable(
  "chain_txs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    lane: text("lane").notNull(), // operator | rewards
    purpose: text("purpose").notNull(), // release | refund | claim_from_pot | feed_update | pause | cashback | ...
    refId: text("ref_id").notNull(),
    signer: text("signer").notNull(),
    nonce: integer("nonce").notNull(),
    rawTx: text("raw_tx").notNull(),
    txHash: text("tx_hash").notNull(),
    status: text("status").notNull().default("signed"), // signed | broadcast | confirmed | reverted
    blockNumber: bigint("block_number", { mode: "bigint" }),
    error: text("error"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("chain_txs_purpose_ref_uidx").on(t.purpose, t.refId),
    uniqueIndex("chain_txs_signer_nonce_uidx").on(t.signer, t.nonce),
  ],
);

// ── Webhooks ───────────────────────────────────────────────────────────────────────────────────

export const webhookEvents = pgTable(
  "webhook_events",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    provider: text("provider").notNull(),
    bodySha256: text("body_sha256").notNull(),
    requestId: text("request_id"),
    body: jsonb("body").notNull(),
    receivedAt: createdAt(),
    processedAt: timestamp("processed_at", { withTimezone: true }),
  },
  (t) => [uniqueIndex("webhook_events_body_uidx").on(t.provider, t.bodySha256)],
);

export const sqlNow = sql`now()`;

// ── Support (C8) ───────────────────────────────────────────────────────────────────────────────

/**
 * "Report a problem" on an order. Only the wallet that paid can open one (signed in), and the thread shows on the
 * order page; operators answer from /ops.
 */
export const tickets = pgTable(
  "tickets",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id),
    /** The payer, lowercase. */
    wallet: text("wallet").notNull(),
    /** not_received | wrong_amount | wrong_number | other */
    reason: text("reason").notNull(),
    /** open (waiting on us) | answered (waiting on the payer) | closed */
    status: text("status").notNull().default("open"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("tickets_order_idx").on(t.orderId), index("tickets_status_idx").on(t.status, t.updatedAt)],
);

export const ticketMessages = pgTable(
  "ticket_messages",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    ticketId: uuid("ticket_id")
      .notNull()
      .references(() => tickets.id),
    /** user | ops */
    author: text("author").notNull(),
    authorWallet: text("author_wallet").notNull(),
    body: text("body").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("ticket_messages_ticket_idx").on(t.ticketId, t.createdAt)],
);

// ── Saved recipients (C7) ──────────────────────────────────────────────────────────────────────

/**
 * Numbers, meters and smartcards a wallet saved from a finished order. The recipient is stored encrypted, like on
 * orders, and only its owner (signed in) gets it back, to pre-fill a new payment.
 */
export const beneficiaries = pgTable(
  "beneficiaries",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** The owner, lowercase. */
    wallet: text("wallet").notNull(),
    /** phone | meter | smartcard (what the number is, so one phone serves airtime and data). */
    kind: text("kind").notNull(),
    /** The service last used with it (network, DisCo, TV provider). */
    serviceId: text("service_id").notNull(),
    meterType: text("meter_type"),
    recipientEnc: text("recipient_enc").notNull(),
    recipientHash: text("recipient_hash").notNull(),
    recipientLast4: text("recipient_last4").notNull(),
    label: text("label").notNull(),
    holderMasked: text("holder_masked"),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }).notNull().defaultNow(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("beneficiaries_wallet_recipient_uidx").on(t.wallet, t.kind, t.recipientHash),
    index("beneficiaries_wallet_idx").on(t.wallet, t.lastUsedAt),
  ],
);

// ── Agents ───────────────────────────────────────────────────────────────────────────────

/**
 * Drops: someone funds a pot in the escrow, and people claim airtime or data from it with a signature. The
 * pot lives on chain (`TodokuEscrow.pots`); this row is what the chain doesn't know: the title, the rule, the
 * naira value of a claim, and how the claims went.
 */
export const drops = pgTable(
  "drops",
  {
    id: text("id").primaryKey(),
    /** bytes32 pot id in the escrow (random). */
    potId: text("pot_id").notNull(),
    escrowAddress: text("escrow_address").notNull(),
    funder: text("funder").notNull(),
    title: text("title").notNull(),
    message: text("message"),
    /** airtime | data */
    kind: text("kind").notNull(),
    /** A network (`mtn`), or null for any network (airtime only). */
    network: text("network"),
    /** Data drops: the plan every claimer gets. */
    planCode: text("plan_code"),
    planName: text("plan_name"),
    /** What each claimer gets, in naira. */
    perClaimLocal: numeric("per_claim_local", { precision: 14, scale: 2 }).notNull(),
    currency: text("currency").notNull().default("NGN"),
    /** Micro-QUSDC the escrow reserves per claim (fixed at funding, with the quote margin). */
    perClaimQusdc: bigint("per_claim_qusdc", { mode: "bigint" }).notNull(),
    claims: integer("claims").notNull(),
    /** open: one claim per phone and per wallet | verified: verified QIE ID only, one per ID. */
    rule: text("rule").notNull(),
    endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
    /** funding | live | ended */
    status: text("status").notNull().default("funding"),
    fundedQusdc: bigint("funded_qusdc", { mode: "bigint" }).notNull().default(sql`0`),
    fundTxHash: text("fund_tx_hash"),
    fundedAt: timestamp("funded_at", { withTimezone: true }),
    /** What went back to the funder when the drop ended. */
    returnedQusdc: bigint("returned_qusdc", { mode: "bigint" }),
    returnTxHash: text("return_tx_hash"),
    /** The funding quote in force (re-signed when it expires before funding). */
    terms: jsonb("terms").notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("drops_pot_uidx").on(t.escrowAddress, t.potId),
    index("drops_funder_idx").on(t.funder, t.createdAt),
    index("drops_status_idx").on(t.status, t.endsAt),
  ],
);

/**
 * One claim on a drop. `open` claims count against the drop and its one-per-phone / wallet / QIE ID rule; a claim
 * whose order failed or expired turns `void`, so the person can try again (the money went back to the pot).
 */
export const dropClaims = pgTable(
  "drop_claims",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    dropId: text("drop_id")
      .notNull()
      .references(() => drops.id),
    claimer: text("claimer").notNull(),
    phoneHash: text("phone_hash").notNull(),
    /** The claimer's `.qie` name on verified-only drops (one claim per ID). */
    qieName: text("qie_name"),
    orderId: uuid("order_id").notNull(),
    /** open | void */
    status: text("status").notNull().default("open"),
    signature: text("signature").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("drop_claims_wallet_uidx").on(t.dropId, t.claimer).where(sql`${t.status} = 'open'`),
    uniqueIndex("drop_claims_phone_uidx").on(t.dropId, t.phoneHash).where(sql`${t.status} = 'open'`),
    uniqueIndex("drop_claims_name_uidx").on(t.dropId, t.qieName).where(sql`${t.status} = 'open' and ${t.qieName} is not null`),
    uniqueIndex("drop_claims_order_uidx").on(t.orderId),
    index("drop_claims_drop_idx").on(t.dropId, t.createdAt),
  ],
);

/**
 * Shops and agents who sell to walk-in customers at the agent price. A wallet qualifies with a verified QIE ID or a
 * paid `.qie` name (checked on chain), and keeps the agent price only while it still does; an operator can suspend.
 */
export const agents = pgTable(
  "agents",
  {
    wallet: text("wallet").primaryKey(),
    /** The storefront address, `/a/<handle>`: the `.qie` label when the agent has one. */
    handle: text("handle").notNull(),
    shopName: text("shop_name").notNull(),
    area: text("area").notNull(),
    /** The shop's phone, encrypted; shown on its printed receipts. */
    phoneEnc: text("phone_enc").notNull(),
    /** verified | paid_id: how the wallet qualified, last time it was checked. */
    basis: text("basis").notNull(),
    qieName: text("qie_name"),
    /** active | suspended (by an operator, with a reason). */
    status: text("status").notNull().default("active"),
    statusReason: text("status_reason"),
    /** Service kinds the storefront lists. */
    offers: jsonb("offers").$type<string[]>().notNull(),
    /** Receipt printer paper width in mm (58 or 80). */
    printWidth: integer("print_width").notNull().default(58),
    qualifiedAt: timestamp("qualified_at", { withTimezone: true }).notNull().defaultNow(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("agents_handle_uidx").on(t.handle)],
);

// ── Rewards (C12 cashback, C21 referral) ───────────────────────────────────────────────────────

/**
 * Every reward earned, one row per order × kind × wallet. Amounts are fixed in QIE when earned (at that minute's
 * price). `pending` rows are sent together per wallet by the payout job; a reversal adds a negative row that is
 * netted against the next payout.
 */
export const rewards = pgTable(
  "rewards",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    wallet: text("wallet").notNull(),
    /** cashback | referral | shop (storefront share, C10) | <kind>_reversal */
    kind: text("kind").notNull(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id),
    amountLocal: numeric("amount_local", { precision: 14, scale: 2 }).notNull(),
    currency: text("currency").notNull(),
    /** QIE in wei, negative for a reversal. */
    amountWei: numeric("amount_wei", { precision: 78, scale: 0 }).notNull(),
    multiplier: numeric("multiplier", { precision: 4, scale: 2 }),
    /** pending | sending | sent | void (reversed before it was sent) | skipped (cap reached) */
    status: text("status").notNull().default("pending"),
    note: text("note"),
    payoutId: uuid("payout_id"),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("rewards_order_kind_wallet_uidx").on(t.orderId, t.kind, t.wallet),
    index("rewards_wallet_idx").on(t.wallet, t.createdAt),
    index("rewards_pending_idx").on(t.status, t.wallet),
  ],
);

/** One QIE transfer from the rewards wallet, paying all of a wallet's pending rewards at once. */
export const rewardPayouts = pgTable("reward_payouts", {
  id: uuid("id").primaryKey().defaultRandom(),
  wallet: text("wallet").notNull(),
  amountWei: numeric("amount_wei", { precision: 78, scale: 0 }).notNull(),
  /** sending | sent | failed (stopped retrying; an operator looks) */
  status: text("status").notNull().default("sending"),
  attempts: integer("attempts").notNull().default(0),
  txHash: text("tx_hash"),
  createdAt: createdAt(),
  sentAt: timestamp("sent_at", { withTimezone: true }),
});

// ── Pay-for-me ───────────────────────────────────────────────────────────────────────────────

/**
 * Someone asks another person to pay one bill: `/p/<id>`. The bill was checked with the provider when the link was
 * made (the verified name is kept); the number itself stays encrypted and the link shows only its last digits.
 */
export const payLinks = pgTable(
  "pay_links",
  {
    /** Random and unguessable: the link is the only way in. */
    id: text("id").primaryKey(),
    serviceId: text("service_id").notNull(),
    kind: text("kind").notNull(),
    recipientEnc: text("recipient_enc").notNull(),
    recipientLast4: text("recipient_last4").notNull(),
    contactPhoneEnc: text("contact_phone_enc").notNull(),
    holderMasked: text("holder_masked"),
    planCode: text("plan_code"),
    planName: text("plan_name"),
    meterType: text("meter_type"),
    subscriptionType: text("subscription_type"),
    quantity: integer("quantity"),
    amountLocal: numeric("amount_local", { precision: 14, scale: 2 }).notNull(),
    currency: text("currency").notNull(),
    /** The asker's short note to the payer. */
    note: text("note"),
    /** The asker's wallet, when they had one signed in (they hear about the payment on Telegram if linked). */
    requester: text("requester"),
    /** The link sent as a card into Telegram chats (inline message ids), so each card can turn to "Paid". */
    telegramCards: jsonb("telegram_cards").$type<string[]>().notNull().default(sql`'[]'::jsonb`),
    createdAt: createdAt(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    /** Set when the asker edited the bill (the agent card's Edit): the link that took this one's place. */
    replacedBy: text("replaced_by"),
    /** Set when the asker cancelled the link before anyone paid (the agent card's Cancel). */
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
  },
  (t) => [index("pay_links_requester_idx").on(t.requester, t.createdAt)],
);

// ── Your first bill is on us (S3) ────────────────────────────────────────────────────────────

/** One free first bill per person, paid into the escrow by Todoku's welcome wallet (the person owns the order). */
export const trials = pgTable(
  "trials",
  {
    /** The person's wallet (their passkey wallet or their own), lowercase. */
    owner: text("owner").primaryKey(),
    orderId: uuid("order_id").notNull(),
    /** The number it went to, hashed (live mode: one free bill per number too). Null for the demo line. */
    phoneHash: text("phone_hash"),
    ip: text("ip"),
    /** A random id kept on the device (one free bill per device too). */
    deviceId: text("device_id"),
    createdAt: createdAt(),
  },
  (t) => [
    index("trials_created_idx").on(t.createdAt),
    index("trials_ip_idx").on(t.ip, t.createdAt),
    uniqueIndex("trials_phone_uidx").on(t.phoneHash),
    uniqueIndex("trials_device_uidx").on(t.deviceId),
  ],
);

// ── Pay by sending QIE (S4) ──────────────────────────────────────────────────────────────────

/**
 * A bill's own address (`PayInbox`, contracts/src/PayInbox.sol): a person sends plain QIE there from any wallet or an
 * exchange; the worker pays the order into the escrow as soon as enough has arrived, or sends it all to `refundTo`.
 * The order row is a normal quote with `payer` = this address and a 30-minute hold.
 */
export const payInboxes = pgTable(
  "pay_inboxes",
  {
    orderId: uuid("order_id").primaryKey(),
    /** The inbox address (lowercase), derived from the factory, the order key and the refund address. */
    address: text("address").notNull(),
    factory: text("factory").notNull(),
    /** = orders.chain_order_id: the one escrow order this inbox may pay. */
    orderKey: text("order_key").notNull(),
    refundTo: text("refund_to").notNull(),
    /** awaiting → paid | partial → paid | refunding → refunded | expired (nothing arrived). */
    status: text("status").notNull().default("awaiting"),
    /** Last balance the watcher saw (wei), so the page can say "received 0.7 of 1.0". */
    receivedWei: text("received_wei").notNull().default("0"),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    payTxHash: text("pay_tx_hash"),
    sweepTxHash: text("sweep_tx_hash"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("pay_inboxes_address_uidx").on(t.address), index("pay_inboxes_status_idx").on(t.status, t.expiresAt)],
);

// ── Telegram ─────────────────────────────────────────────────────────────────────────────────

/** Which chat hears about a wallet's orders. One chat per wallet; a chat may follow several wallets. */
export const telegramLinks = pgTable(
  "telegram_links",
  {
    wallet: text("wallet").primaryKey(),
    chatId: text("chat_id").notNull(),
    username: text("username"),
    firstName: text("first_name"),
    linkedAt: createdAt(),
  },
  (t) => [index("telegram_links_chat_idx").on(t.chatId)],
);

/** One-time codes behind "Connect Telegram" (`t.me/<bot>?start=<code>`), good for a few minutes. */
export const telegramCodes = pgTable("telegram_codes", {
  code: text("code").primaryKey(),
  wallet: text("wallet").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  usedAt: timestamp("used_at", { withTimezone: true }),
  createdAt: createdAt(),
});

/** The notice an order's payer (or a pay link's asker) got in a chat, so a retried job never sends it twice. */
export const telegramMessages = pgTable(
  "telegram_messages",
  {
    orderId: uuid("order_id").notNull(),
    chatId: text("chat_id").notNull(),
    /** `payer` or `asker` (a pay link's requester): one chat may follow both wallets. */
    audience: text("audience").notNull().default("payer"),
    messageId: integer("message_id").notNull(),
    /** The status last sent (`sending:<status>` while a send is in flight). */
    shown: text("shown").notNull(),
    updatedAt: updatedAt(),
  },
  (t) => [primaryKey({ columns: [t.orderId, t.chatId, t.audience] })],
);

/** Reminders: a TV bouquet's due date, a data plan running out, or "remind me in N days". One of each per order. */
export const reminders = pgTable(
  "reminders",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    wallet: text("wallet").notNull(),
    orderId: uuid("order_id").notNull(),
    /** `tv_due`, `plan_end` or `custom`. */
    kind: text("kind").notNull(),
    remindAt: timestamp("remind_at", { withTimezone: true }).notNull(),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    /** Failed sends; a reminder that keeps failing is dropped. */
    attempts: integer("attempts").notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("reminders_order_kind_uidx").on(t.orderId, t.kind), index("reminders_due_idx").on(t.remindAt)],
);

// ── Agent sign-in (OAuth for the MCP endpoint, S13b) ───────────────────────────────────────────────

/** Apps that sign in: Client ID Metadata Documents (cached) and dynamically registered clients. */
export const oauthClients = pgTable("oauth_clients", {
  /** The metadata document's URL, or `dcr_<random>` for a registered client. */
  clientId: text("client_id").primaryKey(),
  /** `cimd` or `dcr`. */
  kind: text("kind").notNull(),
  /** What the app calls itself; shown next to the host we checked, never alone. */
  name: text("name"),
  redirectUris: jsonb("redirect_uris").$type<string[]>().notNull(),
  fetchedAt: timestamp("fetched_at", { withTimezone: true }),
  createdAt: createdAt(),
});

/** One sign-in attempt: made by /oauth/authorize, signed by the wallet, then turned into one code. */
export const oauthRequests = pgTable("oauth_requests", {
  id: uuid("id").primaryKey().defaultRandom(),
  clientId: text("client_id").notNull(),
  /** How the app is shown on the page and in the account list, e.g. "Claude (claude.ai)". */
  clientLabel: text("client_label").notNull(),
  redirectUri: text("redirect_uri").notNull(),
  state: text("state"),
  codeChallenge: text("code_challenge").notNull(),
  resource: text("resource").notNull(),
  scopes: jsonb("scopes").$type<string[]>().notNull(),
  nonce: text("nonce").notNull(),
  /** Set when the sign-in message is made for a wallet. */
  wallet: text("wallet"),
  message: text("message"),
  codeHash: text("code_hash").unique(),
  approvedAt: timestamp("approved_at", { withTimezone: true }),
  usedAt: timestamp("used_at", { withTimezone: true }),
  /** 10 minutes to sign in; then 60 seconds for the app to collect the code. */
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: createdAt(),
});

/** A connected AI app: one per sign-in. Disconnecting it ends every token under it. */
export const oauthGrants = pgTable(
  "oauth_grants",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    wallet: text("wallet").notNull(),
    clientId: text("client_id").notNull(),
    clientLabel: text("client_label").notNull(),
    scopes: jsonb("scopes").$type<string[]>().notNull(),
    resource: text("resource").notNull(),
    /** The sign-in request it came from: a reused code ends the grant. */
    requestId: uuid("request_id").notNull().unique(),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [index("oauth_grants_wallet_idx").on(t.wallet)],
);

/** Access and refresh tokens, kept only as SHA-256 hashes. */
export const oauthTokens = pgTable(
  "oauth_tokens",
  {
    tokenHash: text("token_hash").primaryKey(),
    grantId: uuid("grant_id")
      .notNull()
      .references(() => oauthGrants.id),
    /** `access` or `refresh`. */
    kind: text("kind").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    /** Refresh tokens work once; a second use means it leaked, and the whole grant ends. */
    rotatedAt: timestamp("rotated_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [index("oauth_tokens_grant_idx").on(t.grantId)],
);
