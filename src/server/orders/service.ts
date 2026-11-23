import { randomBytes } from "node:crypto";

import { type Address, type Hex, getAddress, isAddress } from "viem";

import { DEMO_LINE, QUOTE } from "@/config/constants";
import { serverEnv } from "@/config/env";
import { type ServiceEntry, serviceById } from "@/config/services";
import { encrypt, identifierHash, last4, maskName } from "@/server/crypto/pii";
import { quoteQieForExactQusdc } from "@/server/chain/qiedex";
import { signQuote } from "@/server/chain/quote-signer";
import { db } from "@/server/db/client";
import { orderEvents, orders } from "@/server/db/schema";
import { demoLine } from "@/server/demo-line";
import { identityFor } from "@/server/identity/qie-id";
import { isNgPhoneService, normalizeNgPhone, isValidNgPhone } from "@/lib/phone";
import { getPlans, verifyRecipient } from "@/server/providers/vtpass/catalog";
import { isVtpassConfigured } from "@/server/providers/vtpass/client";
import { type RateCurrency, currentRate, localToMicroQusdc } from "@/server/rates";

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
  const recipient =
    service.recipient === "none"
      ? ""
      : isNgPhoneService(service)
        ? normalizeNgPhone(req.recipient ?? "")
        : digitsOnly(req.recipient ?? "");
  if (isNgPhoneService(service) && !isValidNgPhone(recipient, { sandbox: env.VTPASS_ENV === "sandbox" })) {
    throw new QuoteError("bad_request", "Enter a valid Nigerian mobile number");
  }
  if (service.recipient !== "none" && recipient.length < 6) {
    throw new QuoteError("bad_request", "Enter a valid number");
  }

  let amountLocal: number;
  let planName: string | null = null;
  if (service.planBased && req.subscriptionType !== "renew") {
    if (!req.planCode) throw new QuoteError("bad_request", "Choose a plan");
    const plan = (await getPlans(service.providerServiceId)).find((p) => p.code === req.planCode);
    if (!plan) throw new QuoteError("bad_request", "That plan is no longer available");
    amountLocal = plan.amount * (req.quantity ?? 1);
    planName = plan.name;
  } else {
    amountLocal = Number(req.amountLocal);
    if (!Number.isFinite(amountLocal) || amountLocal <= 0) throw new QuoteError("bad_request", "Enter an amount");
  }
  amountLocal = Math.round(amountLocal * 100) / 100;
  if (!service.planBased && service.minLocal && amountLocal < service.minLocal) {
    throw new QuoteError("below_minimum", `The minimum for ${service.name} is ${service.minLocal}`);
  }

  // ── Verify before pay (add-on 1) ────────────────────────────────────────────────────────────────
  let holderMasked: string | null = null;
  if (service.verifiable && recipient) {
    const type = service.kind === "electricity" ? (req.meterType ?? "prepaid") : undefined;
    const verified = await verifyRecipient(service.providerServiceId, recipient, type);
    if (verified.problem === "provider_unavailable") throw new QuoteError("provider_unavailable", "Can't check this right now");
    if (verified.problem === "not_found") throw new QuoteError("recipient_not_found", "We couldn't find this account");
    if (verified.problem === "cannot_vend") throw new QuoteError("cannot_vend", "This account can't be topped up right now");
    if (verified.minimumAmount && amountLocal < verified.minimumAmount) {
      throw new QuoteError("below_minimum", `The minimum for this account is ${verified.minimumAmount}`);
    }
    if (req.subscriptionType === "renew" && verified.renewalAmount) amountLocal = verified.renewalAmount;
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

  const contactPhone = service.recipient === "phone" ? recipient : digitsOnly(req.contactPhone ?? "");
  const terms = {
    rate: { localPerUsd: rate.localPerUsd, marginBps: rate.marginBps, source: rate.source },
    limits: { verified: identity.verified },
    commission: service.commission,
    commissionCap: service.commissionCap ?? null,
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
      variationCode: req.planCode ?? (service.kind === "electricity" ? (req.meterType ?? "prepaid") : null),
      variationName: planName,
      subscriptionType: req.subscriptionType ?? null,
      meterType: service.kind === "electricity" ? (req.meterType ?? "prepaid") : null,
      quantity: req.quantity ?? null,
      recipientEnc: encrypt(recipient || "-"),
      recipientHash,
      recipientLast4: recipient ? last4(recipient) : "",
      holderMasked,
      contactPhoneEnc: contactPhone ? encrypt(contactPhone) : null,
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
  };
}

export { GuardError };
