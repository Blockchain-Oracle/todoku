import { sql } from "drizzle-orm";
import { bigint, index, integer, jsonb, pgTable, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";

/** One row per long-running process (the worker), refreshed every WORKER.heartbeatIntervalMs. */
export const systemHeartbeat = pgTable("system_heartbeat", {
  process: text("process").primaryKey(),
  beatAt: timestamp("beat_at", { withTimezone: true }).notNull().defaultNow(),
  detail: jsonb("detail").$type<Record<string, unknown>>().notNull().default({}),
});

/**
 * One transfer (rule 3: the single record the card, activity, /t/<id> and the explorer all read). The browser only
 * reports transaction hashes; the server checks each on-chain and derives the state (critique #7).
 */
export interface PlanLegRecord {
  id: string;
  kind: "relay" | "bridge" | "unwrap" | "wrap" | "dex" | "qusdc-mint" | "qusdc-redeem" | "send";
  chainId: number;
  label: string;
  /**
   * pending → sent (the user's tx is confirmed) → landed (what it brings has arrived, `arrived` measured on chain).
   * "done" is the old single state, read as landed when `arrived` is set (or the leg is one atomic tx), else as sent.
   */
  state: "pending" | "sent" | "landed" | "done";
  tx: string | null;
  /** What arrived after this leg, in the target token's base units. */
  arrived?: string;
  /** The token this leg lands, where, and the balance there just before it was sent (so arrival is a difference). */
  target?: { chainId: number; token: string; decimals: number };
  before?: string;
  /** What the leg was quoted to bring (the arrival floor is 97% of it). */
  expect?: string;
  /** Relay's request for a Relay leg (status, refunds). */
  requestId?: string | null;
}

export const transfers = pgTable(
  "transfers",
  {
    id: text("id").primaryKey(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    direction: text("direction").notNull().default("in"),
    /** The user's EVM address: the router's recipient, the burn's signer and QIE's payee. */
    userAddress: text("user_address").notNull(),
    fromChainId: integer("from_chain_id").notNull(),
    fromToken: text("from_token").notNull(),
    fromSymbol: text("from_symbol").notNull(),
    fromDecimals: integer("from_decimals").notNull(),
    fromAmount: text("from_amount").notNull(),
    fromUsd: text("from_usd"),
    router: text("router").notNull(),
    lane: text("lane").notNull(),
    requestId: text("request_id"),
    quotedQie: text("quoted_qie").notNull(),
    minQie: text("min_qie").notNull(),
    /** started → filled → burned → done; or refunded / failed / partial / stalled. */
    state: text("state").notNull().default("started"),
    sourceTx: text("source_tx"),
    fillTx: text("fill_tx"),
    /** WQIE this transfer brought to the user's address (the fill receipt's Transfer logs). */
    wqieArrived: text("wqie_arrived"),
    burnTx: text("burn_tx"),
    burnedAt: timestamp("burned_at", { withTimezone: true }),
    burnAmount: text("burn_amount"),
    releaseTx: text("release_tx"),
    releasedQie: text("released_qie"),
    refundTx: text("refund_tx"),
    nudgedAt: timestamp("nudged_at", { withTimezone: true }),
    /** What lands on QIE: native QIE (the default), or WQIE (one wrap the user signs on QIE after the release). */
    deliver: text("deliver").notNull().default("qie"),
    /** Someone else's QIE address (one send the user signs on QIE after the release); null = the user's own. */
    recipient: text("recipient"),
    /** The user's last step on QIE (the wrap or the send), verified on chain. */
    finishTx: text("finish_tx"),
    /** "lane": anything → native QIE (server-watched). "plan": every other QIE bridge route (the browser drives its legs). */
    kind: text("kind").notNull().default("lane"),
    /** A plan's target token (a lane transfer's is native QIE on QIE). */
    toChainId: integer("to_chain_id"),
    toToken: text("to_token"),
    toSymbol: text("to_symbol"),
    toDecimals: integer("to_decimals"),
    /** A plan's legs: [{ id, chainId, state, tx }], each tx checked on chain before it is stored. */
    legs: jsonb("legs").$type<PlanLegRecord[]>(),
    error: text("error"),
  },
  (t) => [index("transfers_user_idx").on(t.userAddress), index("transfers_state_idx").on(t.state), index("transfers_created_idx").on(t.createdAt)],
);

/**
 * Every transaction a server wallet signs, written before broadcast and rebroadcast after a crash (Todoku's ledger),
 * scoped per chain: one key signs on BNB Chain, Ethereum and QIE, each with its own nonces (critique #6).
 */
export const chainTxs = pgTable(
  "chain_txs",
  {
    id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    chainId: integer("chain_id").notNull(),
    signer: text("signer").notNull(),
    nonce: integer("nonce").notNull(),
    purpose: text("purpose").notNull(),
    ref: text("ref").notNull(),
    rawTx: text("raw_tx").notNull(),
    hash: text("hash").notNull(),
    status: text("status").notNull().default("signed"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("chain_txs_nonce_uq").on(t.chainId, t.signer, t.nonce),
    uniqueIndex("chain_txs_ref_uq").on(t.chainId, t.purpose, t.ref),
    index("chain_txs_status_idx").on(t.status),
  ],
);

/** Fee cover (the drip): native gas sent so the user can sign the next step. Reasons come from the chain only. */
export const drips = pgTable(
  "drips",
  {
    id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    transferId: text("transfer_id").notNull(),
    chainId: integer("chain_id").notNull(),
    toAddress: text("to_address").notNull(),
    amountWei: text("amount_wei").notNull(),
    reason: text("reason").notNull(),
    ip: text("ip"),
    txHash: text("tx_hash"),
    status: text("status").notNull().default("queued"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("drips_to_chain_idx").on(t.toAddress, t.chainId, t.createdAt),
    uniqueIndex("drips_transfer_chain_uq").on(t.transferId, t.chainId).where(sql`${t.status} <> 'refused'`),
  ],
);
