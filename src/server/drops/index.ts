import { randomBytes } from "node:crypto";

import { and, asc, desc, eq, or, sql } from "drizzle-orm";
import { type Address, BaseError, ContractFunctionRevertedError, type Hex, encodeFunctionData, getAddress, isAddress } from "viem";

import { DROP, DROP_CLAIM_TYPES, LIMITS, QUOTE, REFUND_REASON } from "@/config/constants";
import { serverEnv } from "@/config/env";
import { type NgNetwork, SERVICES, type ServiceEntry, ngNetworkForPhone } from "@/config/services";
import { todokuEscrowAbi as escrowAbi } from "@/lib/abi/escrow";
import { isValidNgPhone, normalizeNgPhone } from "@/lib/phone";
import { publicClient } from "@/server/chain/client";
import { activeChainId } from "@/server/chain/network";
import { laneAddress, sendOperatorTx } from "@/server/chain/operator";
import { quoteQieForExactQusdc } from "@/server/chain/qiedex";
import { signPotQuote } from "@/server/chain/quote-signer";
import { encrypt, identifierHash, last4 } from "@/server/crypto/pii";
import { db } from "@/server/db/client";
import { dropClaims, drops, orderEvents, orders } from "@/server/db/schema";
import { identityFor } from "@/server/identity/qie-id";
import { enqueueOperator, enqueueVend } from "@/server/jobs/queues";
import { GuardError, assertFloat, assertNotPaused, assertOrderCap, killSwitchKeys } from "@/server/orders/guards";
import { type Tx, transitionOrder } from "@/server/orders/transition";
import { getPlans } from "@/server/providers/vtpass/catalog";
import { isVtpassConfigured } from "@/server/providers/vtpass/client";
import { providerTestMode } from "@/server/providers/test-mode";
import { currentRate, localToMicroQusdc } from "@/server/rates";

/**
 * Drops (C13, D36–D38). Someone funds a pot in the escrow with QIE or QUSDC; people claim airtime or data from it
 * with a signature (no gas). Each claim becomes an ordinary order: the operator moves one claim's worth out of the
 * pot into a held order (`claimFromPot`), the bill is bought, and the order is released, or refunded back into the
 * pot for the next person. When the drop ends, what's left goes back to the funder on its own.
 */

export type DropKind = "airtime" | "data";
export type DropRule = "open" | "verified";
export type DropStatus = "funding" | "live" | "ended" | "lapsed";
export type DropRow = typeof drops.$inferSelect;

export type DropErrorCode =
  | "bad_request"
  | "not_found"
  | "not_configured"
  | "rate_unavailable"
  | "price_unavailable"
  | "not_live"
  | "ended"
  | "empty"
  | "already_claimed"
  | "not_verified"
  | "own_drop"
  | "bad_signature"
  | "wrong_network"
  | "over_cap"
  | "paused"
  | "float_low";

export class DropError extends Error {
  constructor(
    readonly code: DropErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "DropError";
  }
}

export const DROP_ERROR_STATUS: Record<DropErrorCode, number> = {
  bad_request: 400,
  not_found: 404,
  not_configured: 503,
  rate_unavailable: 503,
  price_unavailable: 503,
  not_live: 409,
  ended: 410,
  empty: 410,
  already_claimed: 409,
  not_verified: 403,
  own_drop: 403,
  bad_signature: 401,
  wrong_network: 422,
  over_cap: 422,
  paused: 503,
  float_low: 503,
};

/** Guard failures (kill switch, float) read the same to a claimer as to a payer. */
function fromGuard(error: unknown): never {
  if (error instanceof GuardError) {
    if (error.code === "paused") throw new DropError("paused", error.message);
    if (error.code === "float_low") throw new DropError("float_low", error.message);
    if (error.code === "over_order_cap") throw new DropError("over_cap", error.message);
  }
  throw error;
}

function escrow(): Address {
  const address = serverEnv().ESCROW_ADDRESS;
  if (!address) throw new DropError("not_configured", "Drops aren’t open yet");
  return getAddress(address);
}

const NETWORKS: readonly NgNetwork[] = ["mtn", "airtel", "glo", "9mobile"];

function serviceFor(kind: DropKind, network: NgNetwork): ServiceEntry {
  const service = SERVICES.find((s) => s.id === `ng-${kind}-${network}`);
  if (!service) throw new DropError("bad_request", "That network isn’t available");
  return service;
}

/** Anything that reads as a web address (`bit.ly/x`, `site.ng`, `http://…`): a Todoku page must not carry links. */
const LINKISH = /https?:\/\/|www\.|\b[a-z0-9-]{2,}\.[a-z]{2,}(\/|\b)/i;

function cleanTitle(value: string | undefined): string {
  const text = (value ?? "").replace(/\s+/g, " ").trim();
  if (text.length < 2) throw new DropError("bad_request", "Give the drop a title");
  if (text.length > DROP.titleMax) throw new DropError("bad_request", `Keep the title under ${DROP.titleMax} characters`);
  if (!/^[\p{L}\p{N}\p{Emoji_Presentation} &'.,!?()#@:\/-]+$/u.test(text)) throw new DropError("bad_request", "Use letters and numbers in the title");
  if (/todoku/i.test(text)) throw new DropError("bad_request", "The title can’t use the Todoku name");
  if (LINKISH.test(text)) throw new DropError("bad_request", "Links aren’t allowed in the title");
  return text;
}

function cleanMessage(value: string | undefined): string | null {
  const text = (value ?? "").replace(/\s+/g, " ").trim();
  if (!text) return null;
  if (text.length > DROP.messageMax) throw new DropError("bad_request", `Keep the message under ${DROP.messageMax} characters`);
  if (LINKISH.test(text)) throw new DropError("bad_request", "Links aren’t allowed in the message");
  return text;
}

function randomHex32(): Hex {
  return `0x${randomBytes(32).toString("hex")}`;
}

/** Short, unguessable, URL-safe: `/d/<id>`. */
function newDropId(): string {
  return randomBytes(8).toString("base64url");
}

// ── Create and fund ──────────────────────────────────────────────────────────────────────────────

export interface CreateDropInput {
  funder: string;
  title: string;
  message?: string;
  kind: DropKind;
  /** null: any network (airtime only). */
  network: NgNetwork | null;
  /** Airtime per claim, naira. */
  amountLocal?: number;
  /** Data: the plan each claimer gets. */
  planCode?: string;
  claims: number;
  hours: number;
  rule: DropRule;
  asset: "QIE" | "QUSDC";
}

export interface FundingQuote {
  dropId: string;
  escrow: Address;
  potId: Hex;
  funder: Address;
  /** Micro-QUSDC the pot is funded with (per claim × claims). */
  amountQusdc: string;
  perClaimQusdc: string;
  perClaimLocal: number;
  claims: number;
  endsAt: number;
  expiry: number;
  signature: Hex;
  asset: "QIE" | "QUSDC";
  maxQieWei: string | null;
  expectedQieWei: string | null;
  swapCostPct: number | null;
}

interface Priced {
  perClaimLocal: number;
  planName: string | null;
  perClaimQusdc: bigint;
  rate: Awaited<ReturnType<typeof currentRate>>;
}

/** What one claim is worth in naira and what it reserves in QUSDC, at today's rate. */
async function price(kind: DropKind, network: NgNetwork | null, amountLocal: number | undefined, planCode: string | undefined): Promise<Priced> {
  let perClaimLocal: number;
  let planName: string | null = null;
  if (kind === "data") {
    if (!network) throw new DropError("bad_request", "Pick the network for a data drop");
    if (!planCode) throw new DropError("bad_request", "Pick a data plan");
    const plan = (await getPlans(serviceFor("data", network).providerServiceId)).find((p) => p.code === planCode);
    if (!plan) throw new DropError("bad_request", "That plan is no longer available");
    perClaimLocal = plan.amount;
    planName = plan.name;
  } else {
    perClaimLocal = Math.round(Number(amountLocal) * 100) / 100;
    if (!Number.isFinite(perClaimLocal) || perClaimLocal < DROP.minPerClaimLocal || perClaimLocal > DROP.maxPerClaimLocal) {
      throw new DropError("bad_request", `Each claim can be ₦${DROP.minPerClaimLocal}–₦${DROP.maxPerClaimLocal.toLocaleString("en-NG")}`);
    }
  }
  let rate;
  try {
    rate = await currentRate("NGN");
  } catch {
    throw new DropError("rate_unavailable", "Prices are updating, try again in a moment");
  }
  const perClaimQusdc = localToMicroQusdc(perClaimLocal, rate);
  try {
    assertOrderCap(perClaimQusdc);
  } catch (error) {
    fromGuard(error);
  }
  return { perClaimLocal, planName, perClaimQusdc, rate };
}

/** Signs the pot's funding for `asset`, with the QIE price when it's paid in QIE. */
async function fundingQuote(drop: DropRow, asset: "QIE" | "QUSDC"): Promise<FundingQuote> {
  const address = getAddress(drop.escrowAddress);
  const amount = drop.perClaimQusdc * BigInt(drop.claims);
  const expiry = Math.floor(Date.now() / 1000) + QUOTE.ttlSeconds;
  const endsAt = Math.floor(drop.endsAt.getTime() / 1000);
  const funder = getAddress(drop.funder);

  let maxQieWei: bigint | null = null;
  let expectedQieWei: bigint | null = null;
  let swapCostPct: number | null = null;
  if (asset === "QIE") {
    try {
      const q = await quoteQieForExactQusdc(amount);
      if (q.requiresConfirmation) {
        throw new DropError("price_unavailable", "This much moves the QIE price too far. Fund it with QUSDC, or make the drop smaller");
      }
      maxQieWei = q.maxAmountInWei;
      expectedQieWei = q.amountInWei;
      swapCostPct = q.totalCostPct;
    } catch (error) {
      if (error instanceof DropError) throw error;
      throw new DropError("price_unavailable", "QIE price unavailable, try again");
    }
  }
  const signature = await signPotQuote(address, {
    potId: drop.potId as Hex,
    funder,
    amount,
    perClaim: drop.perClaimQusdc,
    endsAt: BigInt(endsAt),
    expiry: BigInt(expiry),
  });
  return {
    dropId: drop.id,
    escrow: address,
    potId: drop.potId as Hex,
    funder,
    amountQusdc: amount.toString(),
    perClaimQusdc: drop.perClaimQusdc.toString(),
    perClaimLocal: Number(drop.perClaimLocal),
    claims: drop.claims,
    endsAt,
    expiry,
    signature,
    asset,
    maxQieWei: maxQieWei?.toString() ?? null,
    expectedQieWei: expectedQieWei?.toString() ?? null,
    swapCostPct,
  };
}

/**
 * A funder's drops count toward the same 24-hour cap as their bills (LIMITS): this drop, their other drops started in
 * the last day, and what they paid for bills themselves. `except` leaves out the drop being priced again.
 */
async function assertBudget(funder: Address, amount: bigint, except?: string): Promise<void> {
  const identity = await identityFor(funder).catch(() => ({ verified: false }));
  const cap = BigInt(identity.verified ? LIMITS.dailyPerVerifiedWalletQusdc : LIMITS.dailyPerWalletQusdc) * 1_000_000n;
  const me = funder.toLowerCase();
  const [spent] = await db().execute<{ drops: string; bills: string }>(sql`
    select
      (select coalesce(sum(per_claim_qusdc * claims), 0) from drops
        where funder = ${me} and created_at > now() - interval '24 hours' and status in ('funding', 'live', 'ended')
          and id <> ${except ?? ""})::text as drops,
      (select coalesce(sum(amount_qusdc), 0) from orders
        where payer = ${me} and created_at > now() - interval '24 hours' and surface <> 'drop'
          and status not in ('quoted', 'expired'))::text as bills`).then((r) => r.rows);
  const used = BigInt(spent?.drops ?? "0") + BigInt(spent?.bills ?? "0");
  if (used + amount > cap) {
    throw new DropError(
      "over_cap",
      `Drops and bills share a ${Number(cap / 1_000_000n)} QUSDC daily limit${identity.verified ? "" : " (more with a verified QIE ID)"}. Fewer claims, or less each`,
    );
  }
}

export async function createDrop(input: CreateDropInput): Promise<FundingQuote> {
  const address = escrow();
  if (!isAddress(input.funder)) throw new DropError("bad_request", "Invalid wallet address");
  const funder = getAddress(input.funder);
  if (input.kind !== "airtime" && input.kind !== "data") throw new DropError("bad_request", "Drops are airtime or data");
  if (input.network !== null && !NETWORKS.includes(input.network)) throw new DropError("bad_request", "Pick a network");
  if (input.rule !== "open" && input.rule !== "verified") throw new DropError("bad_request", "Pick who can claim");
  if (input.asset !== "QIE" && input.asset !== "QUSDC") throw new DropError("bad_request", "Fund with QIE or QUSDC");
  const claims = Math.floor(Number(input.claims));
  if (!Number.isFinite(claims) || claims < DROP.minClaims || claims > DROP.maxClaims) {
    throw new DropError("bad_request", `Between ${DROP.minClaims} and ${DROP.maxClaims} claims`);
  }
  const hours = Number(input.hours);
  if (!Number.isFinite(hours) || hours < DROP.minHours || hours > DROP.maxDays * 24) {
    throw new DropError("bad_request", `A drop runs between ${DROP.minHours} hour and ${DROP.maxDays} days`);
  }
  const title = cleanTitle(input.title);
  const message = cleanMessage(input.message);
  try {
    await assertNotPaused(["global", "surface:drop", `asset:${input.asset}`, `kind:${input.kind}`]);
  } catch (error) {
    fromGuard(error);
  }
  // Never take a pot that can't turn into deliveries: the same open gate as a bill (orders/service.ts prepareLine).
  if (!isVtpassConfigured() && serverEnv().APP_ENV !== "development") {
    throw new DropError("not_configured", "Gifts open when bills do");
  }

  const priced = await price(input.kind, input.network, input.amountLocal, input.planCode);
  await assertBudget(funder, priced.perClaimQusdc * BigInt(claims));

  const [drop] = await db()
    .insert(drops)
    .values({
      id: newDropId(),
      potId: randomHex32(),
      escrowAddress: address.toLowerCase(),
      funder: funder.toLowerCase(),
      title,
      message,
      kind: input.kind,
      network: input.network,
      planCode: input.kind === "data" ? (input.planCode ?? null) : null,
      planName: priced.planName,
      perClaimLocal: priced.perClaimLocal.toFixed(2),
      perClaimQusdc: priced.perClaimQusdc,
      claims,
      rule: input.rule,
      endsAt: new Date(Date.now() + Math.round(hours * 3600) * 1000),
      terms: { rate: { localPerUsd: priced.rate.localPerUsd, marginBps: priced.rate.marginBps, source: priced.rate.source, snapshotId: priced.rate.snapshotId } },
    })
    .returning();
  return fundingQuote(drop, input.asset);
}

/**
 * A fresh funding price for a drop that isn't funded yet (the first one lived a minute). The naira value of a claim
 * stays; what it reserves in QUSDC follows today's rate.
 */
export async function requoteDrop(dropId: string, funder: string, asset: "QIE" | "QUSDC"): Promise<FundingQuote> {
  const drop = await dropById(dropId);
  if (!drop || drop.funder !== funder.toLowerCase()) throw new DropError("not_found", "Drop not found");
  if (drop.status !== "funding") throw new DropError("not_live", "This drop is already funded");
  if (drop.endsAt.getTime() - Date.now() < DROP.minHours * 3600_000) {
    throw new DropError("ended", "This drop’s end time is too close. Start a new one");
  }
  const priced = await price(drop.kind as DropKind, drop.network as NgNetwork | null, Number(drop.perClaimLocal), drop.planCode ?? undefined);
  await assertBudget(getAddress(drop.funder), priced.perClaimQusdc * BigInt(drop.claims), drop.id);
  const [updated] = await db()
    .update(drops)
    .set({
      // A data plan's price may have moved since: the drop takes today's price, in naira and in QUSDC.
      perClaimLocal: priced.perClaimLocal.toFixed(2),
      perClaimQusdc: priced.perClaimQusdc,
      terms: { rate: { localPerUsd: priced.rate.localPerUsd, marginBps: priced.rate.marginBps, source: priced.rate.source, snapshotId: priced.rate.snapshotId } },
      updatedAt: new Date(),
    })
    .where(and(eq(drops.id, drop.id), eq(drops.status, "funding")))
    .returning();
  if (!updated) throw new DropError("not_live", "This drop is already funded");
  return fundingQuote(updated, asset);
}

export async function dropById(id: string): Promise<DropRow | null> {
  if (!/^[A-Za-z0-9_-]{6,20}$/.test(id)) return null;
  const [drop] = await db().select().from(drops).where(eq(drops.id, id)).limit(1);
  return drop ?? null;
}

// ── Claim ────────────────────────────────────────────────────────────────────────────────────────

export interface ClaimInput {
  dropId: string;
  wallet: string;
  phone: string;
  /** The claimer's network when the drop is for any network, or to confirm a ported number. */
  network?: NgNetwork | null;
  issuedAt: number;
  signature: Hex;
}

/** The domain the claimer signs in (not the escrow's: a claim moves nothing on chain by itself). */
export function dropClaimDomain() {
  return { name: "Todoku", version: "1", chainId: activeChainId() } as const;
}

/** Claims still open (counted) on a drop, inside or outside a transaction. */
async function openClaims(target: Tx | ReturnType<typeof db>, dropId: string): Promise<number> {
  const [row] = await target
    .select({ n: sql<number>`count(*)::int` })
    .from(dropClaims)
    .where(and(eq(dropClaims.dropId, dropId), eq(dropClaims.status, "open")));
  return row?.n ?? 0;
}

export async function claimDrop(input: ClaimInput): Promise<{ orderId: string; receiptSlug: string }> {
  const drop = await dropById(input.dropId);
  if (!drop) throw new DropError("not_found", "Drop not found");
  if (drop.status === "funding") throw new DropError("not_live", "This drop isn’t funded yet");
  if (drop.status !== "live") throw new DropError("ended", "This drop has ended");
  // Claims stop a minute early, so the operator's claim always lands before the pot closes.
  if (drop.endsAt.getTime() - Date.now() < 60_000) throw new DropError("ended", "This drop has ended");

  if (!isAddress(input.wallet)) throw new DropError("bad_request", "Invalid wallet address");
  const wallet = getAddress(input.wallet);
  if (wallet.toLowerCase() === drop.funder) throw new DropError("own_drop", "You funded this drop, so you can’t claim from it");
  // A claim turns into a delivery right away: never start one the provider can't send (the pot keeps the money).
  if (!isVtpassConfigured() && serverEnv().APP_ENV !== "development") {
    throw new DropError("not_configured", "Claims open again shortly");
  }

  const sandbox = serverEnv().VTPASS_ENV === "sandbox";
  const phone = normalizeNgPhone(input.phone ?? "");
  if (!isValidNgPhone(phone, { sandbox })) throw new DropError("bad_request", "Enter a valid Nigerian mobile number");

  // The signature proves the wallet asked for this number on this drop, recently. viem's public verify also accepts
  // smart-account signatures (ERC-1271 / 6492).
  const now = Math.floor(Date.now() / 1000);
  if (!Number.isFinite(input.issuedAt) || input.issuedAt > now + 60 || now - input.issuedAt > DROP.claimTtlSeconds) {
    throw new DropError("bad_signature", "That signature is too old. Sign again");
  }
  const valid = await publicClient()
    .verifyTypedData({
      address: wallet,
      domain: dropClaimDomain(),
      types: DROP_CLAIM_TYPES,
      primaryType: "DropClaim",
      message: { drop: drop.id, phone, wallet, issuedAt: BigInt(input.issuedAt) },
      signature: input.signature,
    })
    .catch(() => false);
  if (!valid) throw new DropError("bad_signature", "The signature doesn’t match this wallet");

  const network = input.network ?? ngNetworkForPhone(phone);
  if (!network) throw new DropError("wrong_network", "Pick your network");
  if (drop.network && network !== drop.network) {
    throw new DropError("wrong_network", `This drop is ${drop.network.toUpperCase()} ${drop.kind}. Use a ${drop.network.toUpperCase()} number`);
  }
  const service = serviceFor(drop.kind as DropKind, network);
  if (drop.kind === "data") {
    // The pot reserved this plan's price at funding; if VTpass changed it since, a claim would be charged another amount.
    const plan = (await getPlans(service.providerServiceId)).find((p) => p.code === drop.planCode);
    if (!plan || Math.abs(plan.amount - Number(drop.perClaimLocal)) > 0.001) {
      throw new DropError("paused", "This data plan changed. The drop is paused; the sender can get the rest back when it ends");
    }
  }
  try {
    await assertNotPaused(killSwitchKeys(service, "drop", "QUSDC"));
    await assertFloat(service.provider, Number(drop.perClaimLocal));
  } catch (error) {
    fromGuard(error);
  }

  let qieName: string | null = null;
  if (drop.rule === "verified") {
    const identity = await identityFor(wallet).catch(() => null);
    if (!identity) throw new DropError("not_verified", "Can’t check QIE ID right now. Try again in a minute");
    if (!identity.verified) throw new DropError("not_verified", "This drop is for verified QIE IDs. Verify yours on QIE ID first");
    qieName = identity.qieName ?? wallet.toLowerCase();
  }

  const phoneHash = identifierHash(phone);
  const chainOrderId = randomHex32();
  const receiptSlug = randomBytes(12).toString("base64url");
  const rate = (drop.terms as { rate?: Record<string, unknown> }).rate ?? null;

  const created = await db()
    .transaction(async (tx) => {
      // One claim at a time per drop, so the count can't run past the pot.
      const [locked] = await tx.select({ id: drops.id }).from(drops).where(eq(drops.id, drop.id)).for("update");
      if (!locked) throw new DropError("not_found", "Drop not found");
      if ((await openClaims(tx, drop.id)) >= drop.claims) throw new DropError("empty", "Every claim has been taken");

      const [order] = await tx
        .insert(orders)
        .values({
          chainOrderId,
          receiptSlug,
          escrowAddress: drop.escrowAddress,
          payer: drop.funder,
          surface: "drop",
          country: service.country,
          serviceId: service.id,
          kind: service.kind,
          provider: service.provider,
          providerServiceId: service.providerServiceId,
          variationCode: drop.kind === "data" ? drop.planCode : null,
          variationName: drop.kind === "data" ? drop.planName : null,
          recipientEnc: encrypt(phone),
          recipientHash: phoneHash,
          recipientLast4: last4(phone),
          contactPhoneEnc: encrypt(phone),
          amountLocal: Number(drop.perClaimLocal).toFixed(2),
          currency: drop.currency,
          amountQusdc: drop.perClaimQusdc,
          rateSnapshotId: typeof rate?.snapshotId === "number" ? rate.snapshotId : null,
          terms: {
            rate,
            commission: service.commission,
            commissionCap: service.commissionCap ?? null,
            commissionFlat: service.commissionFlat ?? null,
            // No cashback, invite or shop share on a drop: the funder paid, the claimer got a gift.
            drop: { id: drop.id, title: drop.title, claimer: wallet.toLowerCase() },
            testMode: providerTestMode(service.provider),
          },
          quoteExpiresAt: new Date(Date.now() + DROP.claimOrderTtlSeconds * 1000),
          quoteSignature: input.signature,
          asset: "QUSDC",
          dropId: drop.id,
          claimer: wallet.toLowerCase(),
        })
        .returning({ id: orders.id });
      await tx.insert(orderEvents).values({ orderId: order.id, fromStatus: null, toStatus: "quoted", actor: "drop", detail: { dropId: drop.id } });
      await tx.insert(dropClaims).values({
        dropId: drop.id,
        claimer: wallet.toLowerCase(),
        phoneHash,
        qieName,
        orderId: order.id,
        signature: input.signature,
      });
      return order.id;
    })
    .catch((error) => {
      const constraint = (error as { constraint?: string; cause?: { constraint?: string } }).constraint ??
        (error as { cause?: { constraint?: string } }).cause?.constraint;
      if (constraint === "drop_claims_wallet_uidx") throw new DropError("already_claimed", "This wallet has claimed this drop already");
      if (constraint === "drop_claims_phone_uidx") throw new DropError("already_claimed", "This number has claimed this drop already");
      if (constraint === "drop_claims_name_uidx") throw new DropError("already_claimed", "This QIE ID has claimed this drop already");
      throw error;
    });

  await enqueueOperator({ action: "claim", orderId: created });
  return { orderId: created, receiptSlug };
}

// ── Operator actions (worker) ────────────────────────────────────────────────────────────────────

const POT_GONE = new Set(["PotEmpty", "PotEnded", "PotMismatch", "OrderExists"]);

/** The escrow's custom error behind a failed call, by name (PotEmpty, PotEnded…), or null. */
function revertName(error: unknown): string | null {
  if (!(error instanceof BaseError)) return null;
  const reverted = error.walk((e) => e instanceof ContractFunctionRevertedError);
  return reverted instanceof ContractFunctionRevertedError ? (reverted.data?.errorName ?? null) : null;
}

/**
 * Moves one claim's worth out of the pot into a held order (`claimFromPot`). The receipt's PotOrderCreated event
 * moves the order to held and sends it to delivery. A pot that is empty or over voids the claim at once.
 */
export async function runDropClaim(orderId: string): Promise<"confirmed" | "skipped" | "void"> {
  const [order] = await db().select().from(orders).where(eq(orders.id, orderId)).limit(1);
  if (!order || order.status !== "quoted" || !order.dropId) return "skipped";
  const drop = await dropById(order.dropId);
  if (!drop) return "skipped";
  // Too close to the order's expiry to be sure the claim lands before it: give the person their slot back instead.
  if (order.quoteExpiresAt.getTime() - Date.now() < DROP.claimSendMarginSeconds * 1000) {
    await voidClaim(order.id, "claim_too_late");
    return "void";
  }
  // Ask the escrow first, with its ABI, so an empty or ended pot is recognised by name and the claim freed at once.
  try {
    await publicClient().simulateContract({
      address: getAddress(drop.escrowAddress),
      abi: escrowAbi,
      functionName: "claimFromPot",
      args: [drop.potId as Hex, order.chainOrderId as Hex],
      account: laneAddress("operator"),
    });
  } catch (error) {
    const name = revertName(error);
    if (name && POT_GONE.has(name)) {
      await voidClaim(order.id, name);
      return "void";
    }
    throw error;
  }
  {
    const result = await sendOperatorTx({
      purpose: "claim_from_pot",
      refId: order.id,
      to: getAddress(drop.escrowAddress),
      data: encodeFunctionData({ abi: escrowAbi, functionName: "claimFromPot", args: [drop.potId as Hex, order.chainOrderId as Hex] }),
    });
    return result.status;
  }
}

/** A claim that will never be delivered: its order expires, and the person may claim again. */
async function voidClaim(orderId: string, reason: string): Promise<void> {
  await db().transaction(async (tx) => {
    await transitionOrder({ orderId, from: ["quoted", "awaiting_payment"], to: "expired", actor: "drop", detail: { reason } }, tx);
    await tx.update(dropClaims).set({ status: "void" }).where(eq(dropClaims.orderId, orderId));
  });
}

/** After a drop ends: whatever is left in its pot goes back to the funder (`reclaimPot`, anyone may call it). */
export async function runPotReturn(dropId: string): Promise<"confirmed" | "skipped"> {
  const drop = await dropById(dropId);
  if (!drop || drop.status !== "live" || drop.endsAt.getTime() > Date.now()) return "skipped";
  const pot = await publicClient().readContract({
    address: getAddress(drop.escrowAddress),
    abi: escrowAbi,
    functionName: "getPot",
    args: [drop.potId as Hex],
  });
  if (BigInt(pot.balance) === 0n) {
    await db()
      .update(drops)
      .set({ status: "ended", returnedQusdc: 0n, updatedAt: new Date() })
      .where(and(eq(drops.id, drop.id), eq(drops.status, "live")));
    return "skipped";
  }
  const result = await sendOperatorTx({
    purpose: "reclaim_pot",
    refId: drop.id,
    to: getAddress(drop.escrowAddress),
    data: encodeFunctionData({ abi: escrowAbi, functionName: "reclaimPot", args: [drop.potId as Hex] }),
  });
  return result.status;
}

/**
 * Every minute: claims whose order failed or expired stop counting (the money is back in the pot), drops that ended
 * send their remainder home, and drops nobody funded before their end lapse.
 */
export async function tendDrops(): Promise<{ voided: number; returning: number; lapsed: number }> {
  const voided = await db().execute(sql`
    update drop_claims c set status = 'void'
    from orders o
    where o.id = c.order_id and c.status = 'open' and o.status in ('expired', 'refunded', 'reclaimed')`);
  const lapsed = await db()
    .update(drops)
    .set({ status: "lapsed", updatedAt: new Date() })
    .where(and(eq(drops.status, "funding"), sql`${drops.endsAt} < now()`))
    .returning({ id: drops.id });
  const due = await db()
    .select({ id: drops.id })
    .from(drops)
    .where(and(eq(drops.status, "live"), sql`${drops.endsAt} < now() - interval '15 seconds'`));
  for (const d of due) await enqueueOperator({ action: "reclaim_pot", orderId: d.id });
  return { voided: voided.rowCount ?? 0, returning: due.length, lapsed: lapsed.length };
}

// ── Escrow events (called from the event handler, inside its transaction) ────────────────────────

async function dropByPot(tx: Tx, escrowAddress: string, potId: string): Promise<DropRow | null> {
  const [drop] = await tx
    .select()
    .from(drops)
    .where(and(eq(drops.escrowAddress, escrowAddress), eq(drops.potId, potId.toLowerCase())))
    .limit(1);
  return drop ?? null;
}

export async function onPotFunded(
  tx: Tx,
  event: { address: string; txHash: string },
  args: { potId: string; funder: string; amount: string; endsAt: string },
  at: Date,
): Promise<void> {
  const drop = await dropByPot(tx, event.address, args.potId);
  if (!drop) {
    console.warn(`[drops] PotFunded for an unknown pot ${args.potId} (tx ${event.txHash})`);
    return;
  }
  if (drop.funder !== args.funder.toLowerCase() || Math.floor(drop.endsAt.getTime() / 1000) !== Number(args.endsAt)) {
    console.error(`[drops] PotFunded does not match drop ${drop.id}`, args);
    return;
  }
  // The pot's own per-claim amount is the truth: a funding signed before a later re-price can land first, and every
  // claim's order must ask the escrow for exactly what the pot holds per claim.
  const pot = await publicClient().readContract({
    address: getAddress(drop.escrowAddress),
    abi: escrowAbi,
    functionName: "getPot",
    args: [drop.potId as Hex],
  });
  const perClaim = BigInt(pot.perClaim);
  if (perClaim !== drop.perClaimQusdc) {
    console.warn(`[drops] drop ${drop.id}: per-claim ${drop.perClaimQusdc} → ${perClaim} from the pot on chain`);
  }
  await tx
    .update(drops)
    .set({
      perClaimQusdc: perClaim,
      status: drop.status === "funding" || drop.status === "lapsed" ? "live" : drop.status,
      fundedQusdc: sql`${drops.fundedQusdc} + ${BigInt(args.amount)}`,
      fundTxHash: drop.fundTxHash ?? event.txHash,
      fundedAt: drop.fundedAt ?? at,
      updatedAt: new Date(),
    })
    .where(eq(drops.id, drop.id));
}

/** The operator's claim landed: the order is held by the escrow, exactly like a paid order. */
export async function onPotOrderCreated(
  tx: Tx,
  event: { address: string; txHash: string },
  args: { potId: string; orderId: string; amount: string },
  at: Date,
  after: (() => Promise<unknown>)[],
): Promise<void> {
  const [order] = await tx
    .select()
    .from(orders)
    .where(and(eq(orders.escrowAddress, event.address), eq(orders.chainOrderId, args.orderId.toLowerCase())))
    .limit(1);
  if (!order) {
    console.warn(`[drops] PotOrderCreated for an unknown order ${args.orderId} (tx ${event.txHash})`);
    return;
  }
  const drop = order.dropId ? await dropByPot(tx, event.address, args.potId) : null;
  if (!drop || drop.id !== order.dropId || order.amountQusdc !== BigInt(args.amount)) {
    console.error(`[drops] PotOrderCreated does not match order ${order.id}; holding for review`, args);
    return;
  }
  const moved = await transitionOrder(
    {
      orderId: order.id,
      from: ["quoted", "awaiting_payment", "expired"],
      to: "held",
      actor: "chain",
      detail: { txHash: event.txHash, pot: args.potId },
      patch: { paidAt: at, payTxHash: event.txHash, asset: "QUSDC" },
    },
    tx,
  );
  if (!moved) return;

  // A claim that landed late may have been given up on (voided) while the person claimed again. It is delivered only
  // if its slot is still free; otherwise the money goes straight back into the pot.
  const [claim] = await tx.select().from(dropClaims).where(eq(dropClaims.orderId, order.id)).limit(1);
  let counts = claim?.status === "open";
  if (claim && !counts) {
    const [taken] = await tx
      .select({ id: dropClaims.id })
      .from(dropClaims)
      .where(
        and(
          eq(dropClaims.dropId, drop.id),
          eq(dropClaims.status, "open"),
          or(
            eq(dropClaims.claimer, claim.claimer),
            eq(dropClaims.phoneHash, claim.phoneHash),
            claim.qieName ? eq(dropClaims.qieName, claim.qieName) : undefined,
          ),
        ),
      )
      .limit(1);
    if (!taken && (await openClaims(tx, drop.id)) < drop.claims) {
      await tx.update(dropClaims).set({ status: "open" }).where(eq(dropClaims.id, claim.id));
      counts = true;
    }
  }
  if (counts) {
    after.push(() => enqueueVend(order.id));
    return;
  }
  await transitionOrder(
    { orderId: order.id, from: ["held"], to: "failed", actor: "drop", detail: { reason: "claim_superseded" }, patch: { failureReason: "claim_superseded" } },
    tx,
  );
  after.push(() => enqueueOperator({ action: "refund", orderId: order.id, reason: REFUND_REASON.providerUnavailable }));
}

export async function onPotReclaimed(
  tx: Tx,
  event: { address: string; txHash: string },
  args: { potId: string; amount: string },
): Promise<void> {
  const drop = await dropByPot(tx, event.address, args.potId);
  if (!drop) return;
  await tx
    .update(drops)
    .set({ status: "ended", returnedQusdc: BigInt(args.amount), returnTxHash: event.txHash, updatedAt: new Date() })
    .where(eq(drops.id, drop.id));
}

/** A drop order was refunded (into the pot, or to the funder after the end): its claim stops counting. */
export async function voidClaimOfOrder(tx: Tx, orderId: string): Promise<void> {
  await tx.update(dropClaims).set({ status: "void" }).where(eq(dropClaims.orderId, orderId));
}

// ── Reading ──────────────────────────────────────────────────────────────────────────────────────

export interface DropPublic {
  id: string;
  title: string;
  message: string | null;
  kind: DropKind;
  network: NgNetwork | null;
  planName: string | null;
  perClaimLocal: number;
  claims: number;
  claimed: number;
  delivered: number;
  rule: DropRule;
  endsAt: string;
  status: DropStatus;
  funder: string;
  escrow: string;
  potId: string;
  fundTxHash: string | null;
}

export async function dropPublic(id: string): Promise<DropPublic | null> {
  const drop = await dropById(id);
  if (!drop) return null;
  const [counts] = await db()
    .select({
      open: sql<number>`count(*) filter (where ${dropClaims.status} = 'open')::int`,
      delivered: sql<number>`count(*) filter (where ${dropClaims.status} = 'open' and ${orders.status} in ('delivered', 'released'))::int`,
    })
    .from(dropClaims)
    .innerJoin(orders, eq(orders.id, dropClaims.orderId))
    .where(eq(dropClaims.dropId, drop.id));
  return {
    id: drop.id,
    title: drop.title,
    message: drop.message,
    kind: drop.kind as DropKind,
    network: drop.network as NgNetwork | null,
    planName: drop.planName,
    perClaimLocal: Number(drop.perClaimLocal),
    claims: drop.claims,
    claimed: counts?.open ?? 0,
    delivered: counts?.delivered ?? 0,
    rule: drop.rule as DropRule,
    endsAt: drop.endsAt.toISOString(),
    status: drop.status as DropStatus,
    funder: drop.funder,
    escrow: drop.escrowAddress,
    potId: drop.potId,
    fundTxHash: drop.fundTxHash,
  };
}

export interface DropClaimRow {
  orderId: string;
  network: string;
  last4: string;
  status: string;
  createdAt: string;
  claimer: string;
}

export interface DropDetail extends DropPublic {
  fundedQusdc: string;
  perClaimQusdc: string;
  returnedQusdc: string | null;
  returnTxHash: string | null;
  spentLocal: number;
  claimList: DropClaimRow[];
}

/** The funder's view of one drop: every claim (masked), what was spent and what's left. */
export async function dropDetail(id: string, funder: string): Promise<DropDetail | null> {
  const base = await dropPublic(id);
  const drop = await dropById(id);
  if (!base || !drop || drop.funder !== funder.toLowerCase()) return null;
  const rows = await db()
    .select({
      orderId: orders.id,
      serviceId: orders.serviceId,
      last4: orders.recipientLast4,
      status: orders.status,
      createdAt: orders.createdAt,
      claimer: dropClaims.claimer,
      amountLocal: orders.amountLocal,
    })
    .from(dropClaims)
    .innerJoin(orders, eq(orders.id, dropClaims.orderId))
    .where(eq(dropClaims.dropId, drop.id))
    .orderBy(desc(dropClaims.createdAt))
    .limit(500);
  const spentLocal = rows
    .filter((r) => r.status === "released" || r.status === "delivered")
    .reduce((sum, r) => sum + Number(r.amountLocal), 0);
  return {
    ...base,
    fundedQusdc: drop.fundedQusdc.toString(),
    perClaimQusdc: drop.perClaimQusdc.toString(),
    returnedQusdc: drop.returnedQusdc?.toString() ?? null,
    returnTxHash: drop.returnTxHash,
    spentLocal,
    claimList: rows.map((r) => ({
      orderId: r.orderId,
      network: r.serviceId.split("-").slice(2).join("-"),
      last4: r.last4,
      status: r.status,
      createdAt: r.createdAt.toISOString(),
      claimer: `${r.claimer.slice(0, 6)}…${r.claimer.slice(-4)}`,
    })),
  };
}

export interface DropListItem {
  id: string;
  title: string;
  kind: DropKind;
  network: NgNetwork | null;
  perClaimLocal: number;
  claims: number;
  claimed: number;
  status: DropStatus;
  endsAt: string;
}

/** A funder's drops, newest first (funding ones that lapsed are left out after a day). */
export async function dropsOf(funder: string): Promise<DropListItem[]> {
  const rows = await db()
    .select({
      id: drops.id,
      title: drops.title,
      kind: drops.kind,
      network: drops.network,
      perClaimLocal: drops.perClaimLocal,
      claims: drops.claims,
      status: drops.status,
      endsAt: drops.endsAt,
      // Qualified on purpose: a bare "id" inside the subquery would mean the claim's own id.
      claimed: sql<number>`(select count(*)::int from drop_claims c where c.drop_id = "drops"."id" and c.status = 'open')`,
    })
    .from(drops)
    .where(and(eq(drops.funder, funder.toLowerCase()), sql`not (${drops.status} = 'lapsed' and ${drops.updatedAt} < now() - interval '1 day')`))
    .orderBy(desc(drops.createdAt))
    .limit(50);
  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    kind: r.kind as DropKind,
    network: r.network as NgNetwork | null,
    perClaimLocal: Number(r.perClaimLocal),
    claims: r.claims,
    claimed: r.claimed,
    status: r.status as DropStatus,
    endsAt: r.endsAt.toISOString(),
  }));
}

/**
 * Whether this wallet has a claim on a drop, and where it stands (so the page shows it instead of the form). No ids:
 * anyone who knows a wallet's address could ask, and an order id opens the order.
 */
export async function claimOf(dropId: string, wallet: string): Promise<{ status: string } | null> {
  const [row] = await db()
    .select({ status: orders.status })
    .from(dropClaims)
    .innerJoin(orders, eq(orders.id, dropClaims.orderId))
    .where(and(eq(dropClaims.dropId, dropId), eq(dropClaims.claimer, wallet.toLowerCase()), eq(dropClaims.status, "open")))
    .orderBy(asc(dropClaims.createdAt))
    .limit(1);
  return row ?? null;
}

