import { randomBytes } from "node:crypto";

import { type Address, type Hex, getAddress, isAddress } from "viem";

import { BILLS, DEMO_LINE, QUOTE } from "@/config/constants";
import { serverEnv } from "@/config/env";
import { type ServiceEntry, serviceById } from "@/config/services";
import { encrypt, identifierHash, last4, maskName } from "@/server/crypto/pii";
import { quoteQieForExactQusdc } from "@/server/chain/qiedex";
import { signQuote } from "@/server/chain/quote-signer";
import { db } from "@/server/db/client";
import { orderEvents, orders } from "@/server/db/schema";
import { demoLine } from "@/server/demo-line";
import { identityFor } from "@/server/identity/qie-id";
import { isCompleteRecipient, recipientDigits } from "@/lib/bills";
import { isNgPhoneService, normalizeNgPhone, isValidNgPhone } from "@/lib/phone";
import { getPlans, verifyRecipient } from "@/server/providers/vtpass/catalog";
import { isVtpassConfigured } from "@/server/providers/vtpass/client";
import { type RateCurrency, currentRate, localToMicroQusdc } from "@/server/rates";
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
 * The one order service every surface uses (binding rule 2). `createQuote` prices an order, checks it against
 * every rule, stores it as `quoted` and signs the EIP-712 quote the escrow will accept.
 */

export type PayAsset = "QIE" | "QUSDC";

export interface QuoteRequest {
  payer: string;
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
  asset: PayAsset;
  /** `demo_line`: a gift to the Todoku demo line (C22); the server fills in the service, number and amount. */
  surface: "web" | "agent" | "pay_link" | "telegram" | "mcp" | "demo_line";
  confirmRepeat?: boolean;
  /** The invite link the payer arrived with (`?ref=`), a code or a `.qie` name (C21). */
  ref?: string;
}

export type QuoteErrorCode =
  | GuardError["code"]
  | "unknown_service"
  | "bad_request"
  | "recipient_not_found"
  | "cannot_vend"
  | "below_minimum"
  | "provider_unavailable"
  | "rate_unavailable"
  | "price_unavailable"
  | "not_configured";

export class QuoteError extends Error {
  constructor(
    readonly code: QuoteErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "QuoteError";
  }
}

export interface QuoteResult {
  orderId: string;
  receiptSlug: string;
  escrow: Address;
  chainOrderId: Hex;
  payer: Address;
  amountLocal: number;
  currency: RateCurrency;
  feeLocal: number;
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
  rate: { localPerUsd: number; source: string };
  /** QIE back after delivery (C12): the estimate at today's price, with the QIE ID multiplier applied. */
  cashback: { local: number; qieWei: string | null; multiplier: number; tier: Tier } | null;
}

const CURRENCY_BY_COUNTRY: Record<ServiceEntry["country"], RateCurrency> = {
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
function quantityFor(service: ServiceEntry, req: QuoteRequest): number | null {
  const wanted = req.quantity ?? 1;
  if (service.kind === "exam" && service.recipient === "none") {
    if (!Number.isInteger(wanted) || wanted < 1 || wanted > BILLS.examMaxQuantity) {
      throw new QuoteError("bad_request", `Choose between 1 and ${BILLS.examMaxQuantity} PINs`);
    }
    return wanted;
  }
  return null;
}

export async function createQuote(request: QuoteRequest): Promise<QuoteResult> {
  const env = serverEnv();
  let req = request;
  if (req.surface === "demo_line") {
    // The number never comes from the browser: the server's demo line, at the fixed gift amount. Many people gift
    // the same line, so the repeat question is skipped and "in flight" means this payer's own open gift.
    const line = demoLine();
    if (!line) throw new QuoteError("not_configured", "The demo line isn't open here");
    req = {
      ...req,
      serviceId: line.service.id,
      recipient: line.number,
      amountLocal: DEMO_LINE.amountLocal,
      planCode: undefined,
      confirmRepeat: true,
    };
  }
  if (!env.ESCROW_ADDRESS) throw new QuoteError("not_configured", "Payments are not open yet");
  const escrow = getAddress(env.ESCROW_ADDRESS);

  if (!isAddress(req.payer)) throw new QuoteError("bad_request", "Invalid wallet address");
  const payer = getAddress(req.payer);

  const service = serviceById(req.serviceId);
  if (!service) throw new QuoteError("unknown_service", "Unknown service");

  await assertNotPaused(killSwitchKeys(service, req.surface, req.asset));
  // Never take money for something we can't send. Development keeps quoting so the refund path can be walked.
  if (service.provider === "vtpass" && !isVtpassConfigured() && env.APP_ENV !== "development") {
    throw new QuoteError("not_configured", "This service isn't open yet");
  }

  // ── What exactly is being bought ────────────────────────────────────────────────────────────────
  // One canonical form per recipient, whatever the surface sent (+234…, spaces, dashes), so the repeat and in-flight
  // checks see the same number every time.
  const sandbox = env.VTPASS_ENV === "sandbox";
  const recipient =
    service.recipient === "none"
      ? ""
      : isNgPhoneService(service)
        ? normalizeNgPhone(req.recipient ?? "")
        : digitsOnly(req.recipient ?? "");
  if (isNgPhoneService(service) && !isValidNgPhone(recipient, { sandbox })) {
    throw new QuoteError("bad_request", "Enter a valid Nigerian mobile number");
  }
  const meterType = service.kind === "electricity" ? (req.meterType ?? "prepaid") : undefined;
  if (recipientDigits(service) && !isCompleteRecipient(service, recipient, meterType)) {
    throw new QuoteError("bad_request", `Enter a valid ${RECIPIENT_NOUN[service.recipient]}`);
  }

  // VTpass records a phone with every order (and may text the token or PIN to it). Phone services use the
  // recipient; meters, smartcards and exam PINs need the buyer's own number.
  const contactPhone = isNgPhoneService(service) ? recipient : normalizeNgPhone(req.contactPhone ?? "");
  if (!isValidNgPhone(contactPhone, { sandbox })) {
    throw new QuoteError("bad_request", "Enter a phone number for the SMS");
  }

  const quantity = quantityFor(service, req);
  const renew = service.kind === "tv" && req.subscriptionType === "renew";
  if (renew && !RENEWABLE.has(service.providerServiceId)) {
    throw new QuoteError("bad_request", "Choose a bouquet");
  }

  let amountLocal: number;
  let planName: string | null = null;
  if (service.planBased && !renew) {
    if (!req.planCode) throw new QuoteError("bad_request", "Choose a plan");
    const plan = (await getPlans(service.providerServiceId)).find((p) => p.code === req.planCode);
    if (!plan) throw new QuoteError("bad_request", "That plan is no longer available");
    amountLocal = plan.amount * (quantity ?? 1);
    planName = plan.name;
  } else {
    amountLocal = Number(req.amountLocal);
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
        ? (req.meterType ?? "prepaid")
        : service.recipient === "jamb_profile"
          ? req.planCode
          : undefined;
    const verified = await verifyRecipient(service.providerServiceId, recipient, type);
    if (verified.problem === "provider_unavailable") throw new QuoteError("provider_unavailable", "Can't check this right now");
    if (verified.problem === "not_found") throw new QuoteError("recipient_not_found", "We couldn't find this account");
    if (verified.problem === "cannot_vend") throw new QuoteError("cannot_vend", "This account can't be topped up right now");
    if (verified.minimumAmount && amountLocal < verified.minimumAmount) {
      throw new QuoteError(
        "below_minimum",
        `The minimum for this meter is ₦${verified.minimumAmount.toLocaleString("en-NG")}`,
      );
    }
    if (renew) {
      // A renewal is always the provider's own price for the bouquet on the card, never one the browser sent.
      if (!verified.renewalAmount) throw new QuoteError("bad_request", "Renewal isn't available for this card. Choose a bouquet");
      amountLocal = verified.renewalAmount;
      planName = verified.currentBouquet ? `Renew ${verified.currentBouquet}` : "Renewal";
    }
    holderMasked = maskName(verified.holderName);
  }

  // ── Price ───────────────────────────────────────────────────────────────────────────────────────
  const currency = CURRENCY_BY_COUNTRY[service.country];
  let rate;
  try {
    rate = await currentRate(currency);
  } catch {
    throw new QuoteError("rate_unavailable", "Prices are updating, try again in a moment");
  }
  const feeLocal = 0; // D-fee: shown as "Free"; revenue is the provider commission.
  const amountQusdc = localToMicroQusdc(amountLocal + feeLocal, rate);

  // ── Rules ───────────────────────────────────────────────────────────────────────────────────────
  assertOrderCap(amountQusdc);
  const identity = await identityFor(payer);
  await assertDailyCap(payer.toLowerCase(), amountQusdc, identity.verified);
  await assertFloat(service.provider, amountLocal);
  const recipientHash = identifierHash(recipient || `${service.id}:${payer}`);
  if (req.surface === "demo_line") {
    await assertNoOpenGift(payer);
  } else {
    await assertNotDuplicate({
      recipientHash,
      serviceId: service.id,
      amountLocal,
      confirmRepeat: Boolean(req.confirmRepeat),
    });
  }

  // ── Pay-with-QIE price (exact-out swap on QIEDEX) ───────────────────────────────────────────────
  let maxQieWei: bigint | null = null;
  let expectedQieWei: bigint | null = null;
  let swapCostPct: number | null = null;
  if (req.asset === "QIE") {
    try {
      const q = await quoteQieForExactQusdc(amountQusdc);
      maxQieWei = q.maxAmountInWei;
      expectedQieWei = q.amountInWei;
      swapCostPct = q.totalCostPct;
      if (q.requiresConfirmation) throw new QuoteError("price_unavailable", "This amount moves the QIE price too much");
    } catch (error) {
      if (error instanceof QuoteError) throw error;
      throw new QuoteError("price_unavailable", "QIE price unavailable, try again");
    }
  }

  // ── Store and sign ──────────────────────────────────────────────────────────────────────────────
  const chainOrderId = randomHex32();
  const receiptSlug = randomBytes(12).toString("base64url");
  const expiry = Math.floor(Date.now() / 1000) + QUOTE.ttlSeconds;
  const signature = await signQuote(escrow, {
    payer,
    orderIds: [chainOrderId],
    amounts: [amountQusdc],
    expiry: BigInt(expiry),
  });

  // Rewards (C12, C21): the tier is fixed now so the preview and the payout agree; the invite is checked again on
  // release (only a new wallet's first order can record it).
  const tier = tierFor(identity);
  const commission = commissionLocal(
    { commission: service.commission, commissionCap: service.commissionCap ?? null, commissionFlat: service.commissionFlat ?? null },
    amountLocal,
  );
  const cashbackNaira = cashbackLocal(commission, tier.multiplier);
  let cashbackWei: bigint | null = null;
  try {
    cashbackWei = cashbackNaira > 0 ? localToQieWei(cashbackNaira, rate.localPerUsd, await qiePerUsd()) : 0n;
  } catch {
    cashbackWei = null; // The preview just shows naira.
  }
  // An invite only matters for a wallet that has never paid: don't look it up otherwise.
  const referrer = req.ref && (await canBeReferred(payer)) ? await resolveRef(req.ref).catch(() => null) : null;
  const ref = referrer && referrer.address.toLowerCase() !== payer.toLowerCase() ? referrer.address.toLowerCase() : null;

  const terms = {
    rate: { localPerUsd: rate.localPerUsd, marginBps: rate.marginBps, source: rate.source },
    limits: { verified: identity.verified },
    rewards: { multiplier: tier.multiplier, tier: tier.tier },
    ref,
    commission: service.commission,
    commissionCap: service.commissionCap ?? null,
    commissionFlat: service.commissionFlat ?? null,
    swap: req.asset === "QIE" ? { maxQieWei: maxQieWei?.toString(), costPct: swapCostPct } : null,
  };

  const [order] = await db()
    .insert(orders)
    .values({
      chainOrderId,
      receiptSlug,
      escrowAddress: escrow.toLowerCase(),
      payer: payer.toLowerCase(),
      surface: req.surface,
      country: service.country,
      serviceId: service.id,
      kind: service.kind,
      provider: service.provider,
      providerServiceId: service.providerServiceId,
      variationCode: renew ? null : (req.planCode ?? (service.kind === "electricity" ? (req.meterType ?? "prepaid") : null)),
      variationName: planName,
      subscriptionType: service.kind === "tv" ? (renew ? "renew" : "change") : null,
      meterType: service.kind === "electricity" ? (req.meterType ?? "prepaid") : null,
      quantity,
      recipientEnc: encrypt(recipient || "-"),
      recipientHash,
      recipientLast4: recipient ? last4(recipient) : "",
      holderMasked,
      contactPhoneEnc: encrypt(contactPhone),
      amountLocal: amountLocal.toFixed(2),
      currency,
      amountQusdc,
      feeLocal: feeLocal.toFixed(2),
      rateSnapshotId: rate.snapshotId,
      terms,
      quoteExpiresAt: new Date(expiry * 1000),
      quoteSignature: signature,
      asset: req.asset,
    })
    .returning({ id: orders.id });

  await db()
    .insert(orderEvents)
    .values({ orderId: order.id, fromStatus: null, toStatus: "quoted", actor: req.surface, detail: { asset: req.asset } });

  return {
    orderId: order.id,
    receiptSlug,
    escrow,
    chainOrderId,
    payer,
    amountLocal,
    currency,
    feeLocal,
    amountQusdc: amountQusdc.toString(),
    asset: req.asset,
    maxQieWei: maxQieWei?.toString() ?? null,
    expectedQieWei: expectedQieWei?.toString() ?? null,
    swapCostPct,
    expiry,
    signature,
    holderMasked,
    planName,
    rate: { localPerUsd: rate.localPerUsd, source: rate.source },
    cashback:
      cashbackNaira > 0
        ? { local: cashbackNaira, qieWei: cashbackWei?.toString() ?? null, multiplier: tier.multiplier, tier: tier.tier }
        : null,
  };
}

export { GuardError };
