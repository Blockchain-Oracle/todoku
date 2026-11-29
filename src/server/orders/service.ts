import { randomBytes, randomUUID } from "node:crypto";

import { and, eq, gt, isNotNull, ne, notInArray, or } from "drizzle-orm";
import { type Address, type Hex, getAddress, isAddress } from "viem";

import { AGENT, BILLS, DEMO_LINE, INBOX, LIMITS, QUOTE } from "@/config/constants";
import { serverEnv } from "@/config/env";
import { type ServiceEntry, serviceById } from "@/config/services";
import { decrypt, encrypt, identifierHash, last4, maskName } from "@/server/crypto/pii";
import { quoteQieForExactQusdc } from "@/server/chain/qiedex";
import { type PriceCheck, checkQiePrice } from "@/server/chain/qie-oracle";
import { signQuote } from "@/server/chain/quote-signer";
import { db } from "@/server/db/client";
import { orderEvents, orders, payLinks } from "@/server/db/schema";
import { demoLine } from "@/server/demo-line";
import { identityFor } from "@/server/identity/qie-id";
import { isCompleteRecipient, recipientDigits } from "@/lib/bills";
import { isNgPhoneService, normalizeNgPhone, isValidNgPhone } from "@/lib/phone";
import { agentState, resolveShop } from "@/server/agents";
import { getPlans, verifyRecipient } from "@/server/providers/vtpass/catalog";
import { FONBNK_COUNTRIES, airtimeCost, airtimeLimits, isFonbnkCountry, normalizeIntlPhone } from "@/server/providers/fonbnk/airtime";
import { isFonbnkConfigured } from "@/server/providers/fonbnk/client";
import { isVtpassConfigured } from "@/server/providers/vtpass/client";
import { providerTestMode } from "@/server/providers/test-mode";
import { type RateCurrency, currentRate, localToMicroQusdc, rateFromCost } from "@/server/rates";
import { localToQieWei, qiePerUsd } from "@/server/rates/qie";
import { type Tier, cashbackLocal, commissionLocal, tierFor } from "@/server/rewards/math";
import { canBeReferred, resolveRef } from "@/server/rewards/referral";

import {
  GuardError,
  assertDailyCap,
  assertFloat,
  assertNoOpenGift,
  assertNotDuplicate,
  assertNotPaused,
  assertOrderCap,
  killSwitchKeys,
} from "./guards";

/**
 * The one order service every surface uses (binding rule 2). A quote prices one order, or up to
 * `LIMITS.maxBulkLines` for an agent's bulk sale, checks it against every rule, stores each line as `quoted` and
 * signs the one EIP-712 quote the escrow accepts for all of them (one payment, a status per line).
 */

export type PayAsset = "QIE" | "QUSDC";
export type Surface = "web" | "agent" | "pay_link" | "telegram" | "mcp" | "demo_line";

/** One thing to buy. */
export interface QuoteLine {
  serviceId: string;
  /** Phone, meter, smartcard or JAMB profile id. */
  recipient?: string;
  /** Free amount in local currency (airtime, electricity). Ignored for plan-based services. */
  amountLocal?: number;
  planCode?: string;
  meterType?: "prepaid" | "postpaid";
  subscriptionType?: "renew" | "change";
  quantity?: number;
  /** Phone VTpass records for the order (defaults to the recipient for phone services). */
  contactPhone?: string;
  /** Agent sales: the agent's own note of who it was for. Private to the agent. */
  customerLabel?: string;
  confirmRepeat?: boolean;
}

/**
 * Paid by an address that isn't the person's own wallet (server only): a bill's inbox contract (S4: the owner is the
 * refund address, the escrow order id is fixed in advance and the price holds 30 minutes) or Todoku's welcome wallet
 * paying a free first bill (S3). Limits, history, tokens and cashback follow `owner`.
 */
export interface OnBehalf {
  owner: Address;
  chainOrderId?: Hex;
  holdSeconds?: number;
  trial?: boolean;
}

export interface QuoteRequest extends QuoteLine {
  payer: string;
  asset: PayAsset;
  /** `demo_line`: a gift to the Todoku demo line; the server fills in the service, number and amount. */
  surface: Surface;
  /** The invite link the payer arrived with (`?ref=`), a code or a `.qie` name. */
  ref?: string;
  /** The storefront the payer came through (`/a/<handle>`, C10). */
  shop?: string;
  /** `pay_link`: paying someone's pay-for-me link; the server fills in the bill from the link. */
  payLinkId?: string;
  /** Server only (never from a request body): paid by an address that isn't the person's own wallet. */
  onBehalf?: OnBehalf;
}

export interface BulkQuoteRequest {
  payer: string;
  asset: PayAsset;
  lines: QuoteLine[];
}

export type QuoteErrorCode =
  | GuardError["code"]
  | "unknown_service"
  | "bad_request"
  | "recipient_not_found"
  | "cannot_vend"
  | "below_minimum"
  | "above_maximum"
  | "provider_unavailable"
  | "rate_unavailable"
  | "price_unavailable"
  | "price_moved"
  | "not_configured"
  | "not_agent"
  | "link_closed";

export class QuoteError extends Error {
  /** Bulk sales: the line (0-based) the problem is on. */
  line?: number;
  constructor(
    readonly code: QuoteErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "QuoteError";
  }
}

/** HTTP status for each quote failure. */
export const QUOTE_ERROR_STATUS: Record<string, number> = {
  bad_request: 400,
  unknown_service: 404,
  recipient_not_found: 422,
  cannot_vend: 422,
  below_minimum: 422,
  above_maximum: 422,
  over_order_cap: 422,
  over_daily_cap: 422,
  possible_duplicate: 409,
  in_flight: 409,
  paused: 503,
  float_low: 503,
  provider_unavailable: 503,
  rate_unavailable: 503,
  price_unavailable: 503,
  price_moved: 409,
  not_configured: 503,
  not_agent: 403,
  link_closed: 410,
};

/** A bulk sale's failure names its line; single orders leave it out. */
export function errorLine(error: unknown): number | undefined {
  return (error as { line?: number }).line;
}

interface AgentTerms {
  shopName: string;
  /** What the agent pays less than the face value, across the quote. */
  discountLocal: number;
  share: number;
}

export interface QuoteResult {
  orderId: string;
  receiptSlug: string;
  escrow: Address;
  chainOrderId: Hex;
  payer: Address;
  /** Face value: what the recipient gets. */
  amountLocal: number;
  currency: RateCurrency;
  feeLocal: number;
  /** What the payer pays, in QUSDC (micro). For a bulk sale, all lines together. */
  amountQusdc: string;
  asset: PayAsset;
  /** QIE to send with `payWithQIE` (wei, as a string); leftover returns to the payer. */
  maxQieWei: string | null;
  expectedQieWei: string | null;
  swapCostPct: number | null;
  expiry: number;
  signature: Hex;
  holderMasked: string | null;
  planName: string | null;
  rate: { localPerUsd: number; source: string; marginBps: number };
  /** Test mode: the provider is VTpass's test system (said before signing and on the receipt). */
  testMode: boolean;
  /** QIE's oracle beside the QIEDEX price, for pay-with-QIE quotes (shown on the review sheet as proof). */
  oracle: { usdPerQie: number; dexUsdPerQie: number; updatedAt: string } | null;
  /** QIE back after delivery: the estimate at today's price, with the QIE ID multiplier applied. */
  cashback: { local: number; qieWei: string | null; multiplier: number; tier: Tier } | null;
  /** An agent sale: the agent price. */
  agent: AgentTerms | null;
  /** Placed through a shop's storefront link. */
  viaShop: { shopName: string } | null;
  /** Every order the quote pays for, in the order the escrow gets them (one, or a bulk sale's lines). */
  lines: { orderId: string; chainOrderId: Hex; amountQusdc: string }[];
  /** A bulk sale's id: the batch page shows a status per line. */
  batchId: string | null;
}

export interface BulkQuoteResult extends QuoteResult {
  batchId: string;
  /** Totals across the lines; `amountLocal` above is the face value of all of them. */
  lineDetails: {
    orderId: string;
    serviceId: string;
    recipientLast4: string;
    holderMasked: string | null;
    planName: string | null;
    amountLocal: number;
    discountLocal: number;
    customerLabel: string | null;
  }[];
}

export const CURRENCY_BY_COUNTRY: Record<ServiceEntry["country"], RateCurrency> = {
  NG: "NGN",
  KE: "KES",
  GH: "GHS",
  ZA: "ZAR",
};

function randomHex32(): Hex {
  return `0x${randomBytes(32).toString("hex")}`;
}

function digitsOnly(value: string): string {
  return value.replace(/\D/g, "");
}

const kobo = (n: number) => Math.floor(n * 100) / 100;

const RECIPIENT_NOUN: Record<ServiceEntry["recipient"], string> = {
  phone: "phone number",
  meter: "meter number",
  smartcard: "smartcard number",
  jamb_profile: "JAMB profile code",
  none: "number",
};

/** DStv and GOtv sell renewals of the bouquet on the card (VTpass `subscription_type: renew`). */
const RENEWABLE = new Set(["dstv", "gotv"]);

/**
 * WAEC PINs come in any number up to the cap; everything else is one. TV is one bouquet period per order: the
 * sandbox ignores `quantity` (2026-11-23: quantity 3 was recorded as 1 and charged the amount sent), so how live
 * prices several months is unconfirmed, and the escrow must hold exactly what VTpass charges. Longer periods are
 * their own bouquets (GOtv Lite 3 months / 1 year, Showmax 3 and 6 months).
 */
function quantityFor(service: ServiceEntry, line: QuoteLine): number | null {
  const wanted = line.quantity ?? 1;
  if (service.kind === "exam" && service.recipient === "none") {
    if (!Number.isInteger(wanted) || wanted < 1 || wanted > BILLS.examMaxQuantity) {
      throw new QuoteError("bad_request", `Choose between 1 and ${BILLS.examMaxQuantity} PINs`);
    }
    return wanted;
  }
  return null;
}

/** One line, checked and verified: everything about what is bought, nothing yet about price or payment. */
export interface PreparedLine {
  service: ServiceEntry;
  recipient: string;
  recipientHash: string;
  contactPhone: string;
  quantity: number | null;
  renew: boolean;
  planCode: string | null;
  meterType: "prepaid" | "postpaid" | null;
  amountLocal: number;
  planName: string | null;
  holderMasked: string | null;
  customerLabel: string | null;
  confirmRepeat: boolean;
}

export async function prepareLine(line: QuoteLine, ctx: { surface: Surface; asset: PayAsset; payer: Address }): Promise<PreparedLine> {
  const env = serverEnv();
  const service = serviceById(line.serviceId);
  if (!service) throw new QuoteError("unknown_service", "Unknown service");

  await assertNotPaused(killSwitchKeys(service, ctx.surface, ctx.asset));
  // Never take money for something we can't send. Development keeps quoting so the refund path can be walked.
  if (service.provider === "vtpass" && !isVtpassConfigured() && env.APP_ENV !== "development") {
    throw new QuoteError("not_configured", "This service isn’t open yet");
  }
  if (service.provider === "fonbnk") return prepareFonbnkLine(service, line, ctx);

  // One canonical form per recipient, whatever the surface sent (+234…, spaces, dashes), so the repeat and in-flight
  // checks see the same number every time.
  const sandbox = env.VTPASS_ENV === "sandbox";
  const recipient =
    service.recipient === "none"
      ? ""
      : isNgPhoneService(service)
        ? normalizeNgPhone(line.recipient ?? "")
        : digitsOnly(line.recipient ?? "");
  if (isNgPhoneService(service) && !isValidNgPhone(recipient, { sandbox })) {
    throw new QuoteError("bad_request", "Enter a valid Nigerian mobile number");
  }
  const meterType = service.kind === "electricity" ? (line.meterType ?? "prepaid") : null;
  if (recipientDigits(service) && !isCompleteRecipient(service, recipient, meterType ?? undefined)) {
    throw new QuoteError("bad_request", `Enter a valid ${RECIPIENT_NOUN[service.recipient]}`);
  }

  // VTpass records a phone with every order (and may text the token or PIN to it). Phone services use the
  // recipient; meters, smartcards and exam PINs need the buyer's own number.
  const contactPhone = isNgPhoneService(service) ? recipient : normalizeNgPhone(line.contactPhone ?? "");
  if (!isValidNgPhone(contactPhone, { sandbox })) {
    throw new QuoteError("bad_request", "Enter a phone number for the SMS");
  }

  const quantity = quantityFor(service, line);
  const renew = service.kind === "tv" && line.subscriptionType === "renew";
  if (renew && !RENEWABLE.has(service.providerServiceId)) {
    throw new QuoteError("bad_request", "Choose a bouquet");
  }

  let amountLocal: number;
  let planName: string | null = null;
  if (service.planBased && !renew) {
    if (!line.planCode) throw new QuoteError("bad_request", "Choose a plan");
    const plan = (await getPlans(service.providerServiceId)).find((p) => p.code === line.planCode);
    if (!plan) throw new QuoteError("bad_request", "That plan is no longer available");
    amountLocal = plan.amount * (quantity ?? 1);
    planName = plan.name;
  } else {
    amountLocal = Number(line.amountLocal);
    if (!renew && (!Number.isFinite(amountLocal) || amountLocal <= 0)) throw new QuoteError("bad_request", "Enter an amount");
  }
  amountLocal = Math.round(amountLocal * 100) / 100;
  if (!service.planBased && service.minLocal && amountLocal < service.minLocal) {
    throw new QuoteError("below_minimum", `The minimum for ${service.name} is ₦${service.minLocal.toLocaleString("en-NG")}`);
  }

  // ── Verify before pay (add-on 1) ────────────────────────────────────────────────────────────────
  let holderMasked: string | null = null;
  if (service.verifiable && recipient) {
    const type =
      service.kind === "electricity"
        ? (meterType ?? "prepaid")
        : service.recipient === "jamb_profile"
          ? line.planCode
          : undefined;
    const verified = await verifyRecipient(service.providerServiceId, recipient, type);
    if (verified.problem === "provider_unavailable") throw new QuoteError("provider_unavailable", "Can’t check this right now");
    if (verified.problem === "not_found") throw new QuoteError("recipient_not_found", "We couldn’t find this account");
    if (verified.problem === "cannot_vend") throw new QuoteError("cannot_vend", "This account can’t be topped up right now");
    if (verified.minimumAmount && amountLocal < verified.minimumAmount) {
      throw new QuoteError(
        "below_minimum",
        `The minimum for this meter is ₦${verified.minimumAmount.toLocaleString("en-NG")}`,
      );
    }
    if (renew) {
      // A renewal is always the provider's own price for the bouquet on the card, never one the browser sent.
      if (!verified.renewalAmount) throw new QuoteError("bad_request", "Renewal isn’t available for this card. Choose a bouquet");
      amountLocal = verified.renewalAmount;
      planName = verified.currentBouquet ? `Renew ${verified.currentBouquet}` : "Renewal";
    }
    holderMasked = maskName(verified.holderName);
  }

  const label = ctx.surface === "agent" ? (line.customerLabel ?? "").replace(/\s+/g, " ").trim().slice(0, AGENT.customerLabelMax) : "";
  return {
    service,
    recipient,
    recipientHash: identifierHash(recipient || `${service.id}:${ctx.payer}`),
    contactPhone,
    quantity,
    renew,
    planCode: line.planCode ?? null,
    meterType,
    amountLocal,
    planName,
    holderMasked,
    customerLabel: label || null,
    confirmRepeat: Boolean(line.confirmRepeat),
  };
}

/** Airtime outside Nigeria: an international number, and an amount inside Fonbnk's live limits for the carrier. */
async function prepareFonbnkLine(
  service: ServiceEntry,
  line: QuoteLine,
  ctx: { surface: Surface; payer: Address },
): Promise<PreparedLine> {
  if (!isFonbnkConfigured()) throw new QuoteError("not_configured", "This service isn’t open yet");
  if (!isFonbnkCountry(service.country)) throw new QuoteError("unknown_service", "Unknown service");
  const country = FONBNK_COUNTRIES[service.country];
  const recipient = normalizeIntlPhone(service.country, line.recipient ?? "");
  if (!recipient) throw new QuoteError("bad_request", `Enter a valid ${country.people} mobile number`);
  const amountLocal = Math.round(Number(line.amountLocal) * 100) / 100;
  if (!Number.isFinite(amountLocal) || amountLocal <= 0) throw new QuoteError("bad_request", "Enter an amount");
  let limits: { min: number; max: number };
  try {
    limits = await airtimeLimits(service);
  } catch {
    throw new QuoteError("provider_unavailable", "Can’t price this right now");
  }
  const money = (n: number) => `${country.currency} ${n.toLocaleString("en-US")}`;
  if (amountLocal < limits.min) throw new QuoteError("below_minimum", `The minimum for ${service.name} is ${money(limits.min)}`);
  if (amountLocal > limits.max) throw new QuoteError("above_maximum", `The most for ${service.name} is ${money(limits.max)}`);
  const label = ctx.surface === "agent" ? (line.customerLabel ?? "").replace(/\s+/g, " ").trim().slice(0, AGENT.customerLabelMax) : "";
  return {
    service,
    recipient,
    recipientHash: identifierHash(recipient),
    contactPhone: recipient,
    quantity: null,
    renew: false,
    planCode: null,
    meterType: null,
    amountLocal,
    planName: null,
    holderMasked: null,
    customerLabel: label || null,
    confirmRepeat: Boolean(line.confirmRepeat),
  };
}

/** The agent price needs an agent who may sell right now. */
async function sellingAgent(payer: Address): Promise<AgentTerms> {
  const state = await agentState(payer);
  if (!state?.selling) {
    throw new QuoteError(
      "not_agent",
      state?.reason === "suspended"
        ? "Your shop is paused by Todoku"
        : state?.reason === "lapsed"
          ? "Your QIE ID no longer qualifies for the agent price"
          : "Only agents can sell. Apply in Sell for others",
    );
  }
  return { shopName: state.agent.shopName, discountLocal: 0, share: AGENT.discountShare };
}

/** Runs a line's check and, for a bulk sale, tags a failure with the line it came from. */
async function atLine<T>(index: number | null, run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (index !== null && (error instanceof QuoteError || error instanceof GuardError)) {
      (error as { line?: number }).line = index;
    }
    throw error;
  }
}

/** Prices, checks, signs and stores prepared lines as one payable quote. */
async function quoteLines(input: {
  payer: Address;
  asset: PayAsset;
  surface: Surface;
  lines: PreparedLine[];
  bulk: boolean;
  ref?: string;
  shop?: string;
  payLinkId?: string;
  onBehalf?: OnBehalf;
}): Promise<{ result: QuoteResult; details: BulkQuoteResult["lineDetails"] }> {
  const env = serverEnv();
  if (!env.ESCROW_ADDRESS) throw new QuoteError("not_configured", "Payments are not open yet");
  const escrow = getAddress(env.ESCROW_ADDRESS);
  const { payer, asset, surface, lines, bulk } = input;
  const lineIndex = (i: number) => (bulk ? i : null);

  const currency = CURRENCY_BY_COUNTRY[lines[0].service.country];
  if (lines.some((l) => CURRENCY_BY_COUNTRY[l.service.country] !== currency)) {
    throw new QuoteError("bad_request", "Put one country’s services in a sale");
  }

  // ── Agent price (C10, D9) ───────────────────────────────────────────────────────────────────────
  const agent: AgentTerms | null = surface === "agent" ? await sellingAgent(payer) : null;

  // ── Price ───────────────────────────────────────────────────────────────────────────────────────
  let rate;
  if (lines[0].service.provider === "fonbnk") {
    // Airtime abroad is priced from Fonbnk's own quote: what Todoku's balance pays, Fonbnk's fee included.
    if (lines.length > 1) throw new QuoteError("bad_request", "Buy airtime abroad one number at a time");
    try {
      const cost = await airtimeCost(lines[0].service, lines[0].amountLocal);
      rate = await rateFromCost(currency, lines[0].amountLocal, cost.usd);
    } catch {
      throw new QuoteError("price_unavailable", "Prices are updating, try again in a moment");
    }
  } else {
    try {
      rate = await currentRate(currency);
    } catch {
      throw new QuoteError("rate_unavailable", "Prices are updating, try again in a moment");
    }
  }
  const feeLocal = 0; // D-fee: shown as "Free"; revenue is the provider commission.
  const priced = lines.map((line, i) => {
    const terms = {
      commission: line.service.commission,
      commissionCap: line.service.commissionCap ?? null,
      commissionFlat: line.service.commissionFlat ?? null,
    };
    const commission = commissionLocal(terms, line.amountLocal);
    const discountLocal = agent ? kobo(commission * AGENT.discountShare) : 0;
    const amountQusdc = localToMicroQusdc(line.amountLocal - discountLocal + feeLocal, rate);
    try {
      assertOrderCap(amountQusdc);
    } catch (error) {
      if (bulk) (error as { line?: number }).line = i;
      throw error;
    }
    return { line, terms, commission, discountLocal, amountQusdc };
  });
  const totalQusdc = priced.reduce((sum, p) => sum + p.amountQusdc, 0n);
  if (agent) agent.discountLocal = kobo(priced.reduce((sum, p) => sum + p.discountLocal, 0));

  // ── Rules ───────────────────────────────────────────────────────────────────────────────────────
  // The person behind the payment: the payer's own wallet, or, for a bill's inbox, the refund address.
  const person = input.onBehalf?.owner ?? payer;
  const identity = await identityFor(person);
  await assertDailyCap(
    person.toLowerCase(),
    totalQusdc,
    identity.verified,
    priced.map(({ line }) => ({ recipientHash: line.recipientHash, serviceId: line.service.id, amountLocal: line.amountLocal })),
  );
  const perProvider = new Map<string, number>();
  // The Fonbnk float is USD (its merchant balance), so its lines count in USD; VTpass's is naira.
  for (const { line, amountQusdc } of priced) {
    const units = line.service.provider === "fonbnk" ? Number(amountQusdc) / 1_000_000 : line.amountLocal;
    perProvider.set(line.service.provider, (perProvider.get(line.service.provider) ?? 0) + units);
  }
  const lineKeys = priced.map(({ line }) => ({ recipientHash: line.recipientHash, serviceId: line.service.id, amountLocal: line.amountLocal }));
  for (const [provider, total] of perProvider) {
    await assertFloat(provider, total, { payer: person.toLowerCase(), lines: lineKeys });
  }
  if (surface === "demo_line") {
    await assertNoOpenGift(person);
  } else {
    const seen = new Map<string, number>();
    for (const [i, { line }] of priced.entries()) {
      await atLine(lineIndex(i), async () => {
        // The same number twice in one sale is a typo more often than not.
        const key = `${line.service.id}:${line.recipientHash}`;
        const earlier = seen.get(key);
        if (earlier !== undefined && !line.confirmRepeat) {
          throw new GuardError("possible_duplicate", `Line ${i + 1} repeats line ${earlier + 1}`);
        }
        seen.set(key, i);
        await assertNotDuplicate({
          recipientHash: line.recipientHash,
          serviceId: line.service.id,
          amountLocal: line.amountLocal,
          confirmRepeat: line.confirmRepeat,
        });
      });
    }
  }

  // ── Pay-with-QIE price (exact-out swap on QIEDEX) ───────────────────────────────────────────────
  let maxQieWei: bigint | null = null;
  let expectedQieWei: bigint | null = null;
  let swapCostPct: number | null = null;
  let priceCheck: PriceCheck | null = null;
  if (asset === "QIE") {
    try {
      const q = await quoteQieForExactQusdc(totalQusdc);
      maxQieWei = q.maxAmountInWei;
      expectedQieWei = q.amountInWei;
      swapCostPct = q.totalCostPct;
      if (q.requiresConfirmation) throw new QuoteError("price_unavailable", "This amount moves the QIE price too much");
    } catch (error) {
      if (error instanceof QuoteError) throw error;
      throw new QuoteError("price_unavailable", "QIE price unavailable, try again");
    }
    priceCheck = await checkQiePrice(totalQusdc, expectedQieWei!);
    if (!priceCheck.ok) {
      throw new QuoteError("price_moved", "QIE’s price on QIEDEX is far from QIE’s oracle right now. Pay with QUSDC, or try again in a minute");
    }
  }

  // ── Who else is in it: rewards, invites, the storefront ─────────────────────────────────────────
  // Agent sales earn no cashback (the agent price is the agent's share) and bring no invite.
  const tier = tierFor(identity);
  const single = priced.length === 1 ? priced[0] : null;
  const cashbackNaira = !agent && single ? cashbackLocal(single.commission, tier.multiplier) : 0;
  let cashbackWei: bigint | null = null;
  try {
    cashbackWei = cashbackNaira > 0 ? localToQieWei(cashbackNaira, rate.localPerUsd, await qiePerUsd()) : 0n;
  } catch {
    cashbackWei = null; // The preview just shows naira.
  }
  // An invite only matters for a wallet that has never paid: don't look it up otherwise.
  const referrer = !agent && input.ref && (await canBeReferred(payer)) ? await resolveRef(input.ref).catch(() => null) : null;
  const ref = referrer && referrer.address.toLowerCase() !== payer.toLowerCase() ? referrer.address.toLowerCase() : null;
  const shop = !agent && input.shop ? await resolveShop(input.shop, payer).catch(() => null) : null;

  // ── Store and sign ──────────────────────────────────────────────────────────────────────────────
  const expiry = Math.floor(Date.now() / 1000) + (input.onBehalf?.holdSeconds ?? QUOTE.ttlSeconds);
  const batchId = bulk ? randomUUID() : null;
  if (input.onBehalf && priced.length !== 1) throw new QuoteError("bad_request", "One bill at a time");
  const stored = priced.map((p) => ({
    ...p,
    chainOrderId: input.onBehalf?.chainOrderId ?? randomHex32(),
    receiptSlug: randomBytes(12).toString("base64url"),
  }));
  const signature = await signQuote(escrow, {
    payer,
    orderIds: stored.map((s) => s.chainOrderId),
    amounts: stored.map((s) => s.amountQusdc),
    expiry: BigInt(expiry),
  });

  const ids = await db().transaction(async (tx) => {
    if (input.payLinkId) {
      // A pay link is paid by one person: while someone else holds a live price for it or their payment is on
      // its way, nobody else gets one. The row lock makes two payers at the same instant take turns.
      const [link] = await tx
        .select({ expiresAt: payLinks.expiresAt })
        .from(payLinks)
        .where(eq(payLinks.id, input.payLinkId))
        .for("update");
      // Closed meanwhile (edited by the asker, or out of time): this price must not go out.
      if (!link || link.expiresAt.getTime() <= Date.now()) throw new QuoteError("link_closed", "This pay link has closed");
      const [busy] = await tx
        .select({ id: orders.id })
        .from(orders)
        .where(
          and(
            eq(orders.payLinkId, input.payLinkId),
            ne(orders.payer, payer.toLowerCase()),
            or(
              and(eq(orders.status, "quoted"), gt(orders.quoteExpiresAt, new Date())),
              notInArray(orders.status, ["quoted", "expired", "refunded", "reclaimed", "failed"]),
            ),
          ),
        )
        .limit(1);
      if (busy) throw new QuoteError("link_closed", "Someone else is paying this right now");
    }
    const out: string[] = [];
    for (const s of stored) {
      const { line } = s;
      const terms = {
        rate: { localPerUsd: rate.localPerUsd, marginBps: rate.marginBps, source: rate.source },
        limits: { verified: identity.verified },
        // Rewards: the tier is fixed now so the preview and the payout agree; the invite is checked again
        // on release (only a new wallet's first order can record it).
        ...(agent ? {} : { rewards: { multiplier: tier.multiplier, tier: tier.tier }, ref }),
        ...(agent ? { agent: { share: AGENT.discountShare, discountLocal: s.discountLocal, shopName: agent.shopName } } : {}),
        ...(shop ? { shop: { wallet: shop.wallet, share: AGENT.shopShare } } : {}),
        ...s.terms,
        swap: asset === "QIE" ? { maxQieWei: maxQieWei?.toString(), costPct: swapCostPct, lines: stored.length } : null,
        testMode: providerTestMode(line.service.provider),
        ...(input.onBehalf?.trial ? { trial: true } : {}),
      };
      const [order] = await tx
        .insert(orders)
        .values({
          chainOrderId: s.chainOrderId,
          receiptSlug: s.receiptSlug,
          escrowAddress: escrow.toLowerCase(),
          payer: payer.toLowerCase(),
          surface,
          country: line.service.country,
          serviceId: line.service.id,
          kind: line.service.kind,
          provider: line.service.provider,
          providerServiceId: line.service.providerServiceId,
          variationCode: line.renew ? null : (line.planCode ?? (line.service.kind === "electricity" ? line.meterType : null)),
          variationName: line.planName,
          subscriptionType: line.service.kind === "tv" ? (line.renew ? "renew" : "change") : null,
          meterType: line.meterType,
          quantity: line.quantity,
          recipientEnc: encrypt(line.recipient || "-"),
          recipientHash: line.recipientHash,
          recipientLast4: line.recipient ? last4(line.recipient) : "",
          holderMasked: line.holderMasked,
          contactPhoneEnc: encrypt(line.contactPhone),
          amountLocal: line.amountLocal.toFixed(2),
          currency,
          amountQusdc: s.amountQusdc,
          feeLocal: feeLocal.toFixed(2),
          discountLocal: s.discountLocal.toFixed(2),
          rateSnapshotId: rate.snapshotId,
          terms,
          quoteExpiresAt: new Date(expiry * 1000),
          quoteSignature: signature,
          asset,
          batchId,
          agentId: agent ? payer.toLowerCase() : null,
          customerLabelEnc: line.customerLabel ? encrypt(line.customerLabel) : null,
          viaShop: shop?.wallet ?? null,
          payLinkId: input.payLinkId ?? null,
          owner: input.onBehalf ? input.onBehalf.owner.toLowerCase() : null,
        })
        .returning({ id: orders.id });
      await tx
        .insert(orderEvents)
        .values({ orderId: order.id, fromStatus: null, toStatus: "quoted", actor: surface, detail: { asset, batchId } });
      out.push(order.id);
    }
    return out;
  });

  const first = stored[0];
  return {
    result: {
      orderId: ids[0],
      receiptSlug: first.receiptSlug,
      escrow,
      chainOrderId: first.chainOrderId,
      payer,
      amountLocal: Math.round(priced.reduce((sum, p) => sum + p.line.amountLocal, 0) * 100) / 100,
      currency,
      feeLocal,
      amountQusdc: totalQusdc.toString(),
      asset,
      maxQieWei: maxQieWei?.toString() ?? null,
      expectedQieWei: expectedQieWei?.toString() ?? null,
      swapCostPct,
      expiry,
      signature,
      holderMasked: single?.line.holderMasked ?? null,
      planName: single?.line.planName ?? null,
      rate: { localPerUsd: rate.localPerUsd, source: rate.source, marginBps: rate.marginBps },
      testMode: priced.some((p) => providerTestMode(p.line.service.provider)),
      oracle: priceCheck?.oracle
        ? { usdPerQie: priceCheck.oracle.usdPerQie, dexUsdPerQie: priceCheck.dexUsdPerQie, updatedAt: priceCheck.oracle.updatedAt.toISOString() }
        : null,
      cashback:
        cashbackNaira > 0
          ? { local: cashbackNaira, qieWei: cashbackWei?.toString() ?? null, multiplier: tier.multiplier, tier: tier.tier }
          : null,
      agent,
      viaShop: shop ? { shopName: shop.shopName } : null,
      lines: stored.map((s, i) => ({ orderId: ids[i], chainOrderId: s.chainOrderId, amountQusdc: s.amountQusdc.toString() })),
      batchId,
    },
    details: stored.map((s, i) => ({
      orderId: ids[i],
      serviceId: s.line.service.id,
      recipientLast4: s.line.recipient ? last4(s.line.recipient) : "",
      holderMasked: s.line.holderMasked,
      planName: s.line.planName,
      amountLocal: s.line.amountLocal,
      discountLocal: s.discountLocal,
      customerLabel: s.line.customerLabel,
    })),
  };
}

/** Orders that count as a pay link being paid: paid and not given back. */
const PAID_LINK_STATUSES_EXCLUDED = ["quoted", "awaiting_payment", "expired", "refunded", "reclaimed"];

/** A pay-for-me link's bill as a quote line, refused once the link has expired or someone has paid it. */
export async function payLinkLine(id: string): Promise<QuoteLine> {
  const [link] = await db().select().from(payLinks).where(eq(payLinks.id, id)).limit(1);
  if (!link) throw new QuoteError("link_closed", "This pay link doesn’t exist");
  if (link.cancelledAt) throw new QuoteError("link_closed", "The person who asked cancelled this pay link");
  if (link.expiresAt.getTime() <= Date.now()) throw new QuoteError("link_closed", "This pay link has expired");
  const [paid] = await db()
    .select({ id: orders.id })
    .from(orders)
    .where(and(eq(orders.payLinkId, id), isNotNull(orders.paidAt), notInArray(orders.status, PAID_LINK_STATUSES_EXCLUDED)))
    .limit(1);
  if (paid) throw new QuoteError("link_closed", "Someone already paid this");
  return {
    serviceId: link.serviceId,
    recipient: decrypt(link.recipientEnc),
    contactPhone: decrypt(link.contactPhoneEnc),
    amountLocal: Number(link.amountLocal),
    planCode: link.planCode ?? undefined,
    meterType: (link.meterType as QuoteLine["meterType"]) ?? undefined,
    subscriptionType: (link.subscriptionType as QuoteLine["subscriptionType"]) ?? undefined,
    quantity: link.quantity ?? undefined,
    // The asker may have bought the same thing recently; the link itself is the confirmation.
    confirmRepeat: true,
  };
}

export async function createQuote(request: QuoteRequest): Promise<QuoteResult> {
  let req = request;
  if (req.surface === "pay_link") {
    if (!req.payLinkId) throw new QuoteError("bad_request", "Open the pay link again");
    req = { ...req, ...(await payLinkLine(req.payLinkId)) };
  }
  if (req.surface === "demo_line") {
    // The number never comes from the browser: the server's demo line, at the fixed gift amount. Many people gift
    // the same line, so the repeat question is skipped and "in flight" means this payer's own open gift.
    const line = demoLine();
    if (!line) throw new QuoteError("not_configured", "The demo line isn’t open here");
    req = {
      ...req,
      serviceId: line.service.id,
      recipient: line.number,
      amountLocal: DEMO_LINE.amountLocal,
      planCode: undefined,
      confirmRepeat: true,
    };
  }
  if (!serverEnv().ESCROW_ADDRESS) throw new QuoteError("not_configured", "Payments are not open yet");
  if (!isAddress(req.payer)) throw new QuoteError("bad_request", "Invalid wallet address");
  const payer = getAddress(req.payer);
  const line = await prepareLine(req, { surface: req.surface, asset: req.asset, payer });
  const { result } = await quoteLines({
    payer,
    asset: req.asset,
    surface: req.surface,
    lines: [line],
    bulk: false,
    ref: req.ref,
    shop: req.shop,
    payLinkId: req.surface === "pay_link" ? req.payLinkId : undefined,
    onBehalf: req.onBehalf,
  });
  return result;
}

/**
 * An agent's bulk sale: up to `LIMITS.maxBulkLines` lines, one payment. Each line is checked and verified on
 * its own (a failure names its line); prices, caps and the float are checked for the whole sale.
 */
export async function createBulkQuote(request: BulkQuoteRequest): Promise<BulkQuoteResult> {
  if (!serverEnv().ESCROW_ADDRESS) throw new QuoteError("not_configured", "Payments are not open yet");
  if (!isAddress(request.payer)) throw new QuoteError("bad_request", "Invalid wallet address");
  const payer = getAddress(request.payer);
  if (request.lines.length === 0) throw new QuoteError("bad_request", "Add a line");
  if (request.lines.length > LIMITS.maxBulkLines) {
    throw new QuoteError("bad_request", `A sale holds up to ${LIMITS.maxBulkLines} lines`);
  }
  // Who's selling first: a wallet that isn't an agent never gets to spend 20 provider checks.
  await sellingAgent(payer);
  // Checked one after another: verify calls share the provider's rate limit.
  const prepared: PreparedLine[] = [];
  for (const [i, line] of request.lines.entries()) {
    prepared.push(await atLine(i, () => prepareLine(line, { surface: "agent", asset: request.asset, payer })));
  }
  const { result, details } = await quoteLines({ payer, asset: request.asset, surface: "agent", lines: prepared, bulk: true });
  return { ...result, batchId: result.batchId!, lineDetails: details };
}

export { GuardError };
