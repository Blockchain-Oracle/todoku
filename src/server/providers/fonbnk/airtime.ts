import { createHash } from "node:crypto";

import { FONBNK } from "@/config/constants";
import { clientEnv, serverEnv } from "@/config/env";
import type { ServiceEntry } from "@/config/services";
import { ABROAD_COUNTRIES, type AbroadCountryCode, isAbroadCountry } from "@/lib/intl-phone";

import { type FonbnkLeg, type FonbnkOrder, type FonbnkQuote, FonbnkError, fonbnk } from "./client";

/**
 * Airtime outside Nigeria through Fonbnk (S14): Todoku spends its Fonbnk USD merchant balance and Fonbnk tops up the
 * phone. No crypto moves per order (the merchant-balance flow, docs: flow-examples/merchant-balance-to-fiat.md).
 */

export { normalizeIntlPhone } from "@/lib/intl-phone";

/** The countries Fonbnk serves for Todoku (shared with the screen: src/lib/intl-phone.ts). */
export const FONBNK_COUNTRIES = ABROAD_COUNTRIES;
export type FonbnkCountry = AbroadCountryCode;
export const isFonbnkCountry = isAbroadCountry;

const MERCHANT_BALANCE: FonbnkLeg = { paymentChannel: "merchant_balance", currencyType: "merchant_balance", currencyCode: "USD" };

/** The airtime leg for a service (`providerServiceId` is Fonbnk's carrier code, e.g. `ke_safaricom`). */
function airtimeLeg(service: ServiceEntry, amount?: number): FonbnkLeg {
  if (!isFonbnkCountry(service.country)) throw new Error(`${service.id} is not a Fonbnk country`);
  return {
    paymentChannel: "airtime",
    currencyType: "fiat",
    currencyCode: FONBNK_COUNTRIES[service.country].currency,
    countryIsoCode: service.country,
    carrierCode: service.providerServiceId,
    ...(amount === undefined ? {} : { amount }),
  };
}

// ── Limits (read live; Fonbnk changes them per carrier) ──

const limitsCache = new Map<string, { at: number; value: { min: number; max: number; step: number } }>();

export async function airtimeLimits(service: ServiceEntry): Promise<{ min: number; max: number; step: number }> {
  const cached = limitsCache.get(service.id);
  if (cached && Date.now() - cached.at < FONBNK.limitsCacheSeconds * 1000) return cached.value;
  const answer = await fonbnk.orderLimits(MERCHANT_BALANCE, airtimeLeg(service));
  const value = {
    min: Number(answer.payout.min),
    max: Number(answer.payout.max),
    step: answer.payout.supportsDecimals ? Number(answer.payout.step ?? 0.01) : Math.max(1, Number(answer.payout.step ?? 1)),
  };
  limitsCache.set(service.id, { at: Date.now(), value });
  return value;
}

// ── Price ──

export interface AirtimeCost {
  /** What the merchant balance pays, in USD (Fonbnk's fees included). */
  usd: number;
  /** The payout amount to ask for so the phone receives exactly the amount the user bought. */
  payoutAmount: number;
  quote: FonbnkQuote;
}

/**
 * Prices `amountLocal` of airtime. Fonbnk's fees may come off the payout side, so if the first price would deliver
 * less than asked, the payout is grossed up once and priced again; it never sends less than the user paid for.
 */
export async function airtimeCost(service: ServiceEntry, amountLocal: number): Promise<AirtimeCost> {
  const { step } = await airtimeLimits(service);
  const roundUp = (n: number) => Math.ceil(n / step - 1e-9) * step;
  let payoutAmount = amountLocal;
  let quote = await fonbnk.quote(MERCHANT_BALANCE, airtimeLeg(service, payoutAmount));
  const received = Number(quote.payout.cashout.amountAfterFees);
  if (received + 1e-9 < amountLocal) {
    payoutAmount = roundUp((amountLocal * Number(quote.payout.cashout.amountBeforeFees)) / Math.max(received, 1e-9));
    quote = await fonbnk.quote(MERCHANT_BALANCE, airtimeLeg(service, payoutAmount));
    if (Number(quote.payout.cashout.amountAfterFees) + 1e-9 < amountLocal) {
      throw new FonbnkError(422, "AMOUNT_MISMATCH", "Fonbnk would deliver less than the amount bought");
    }
  }
  return { usd: Number(quote.deposit.cashout.amountBeforeFees), payoutAmount, quote };
}

// ── Send and check ──

/** Fonbnk names the end user by email. Todoku's is one per paying wallet, never a real address of theirs. */
export function fonbnkUserEmail(payer: string): string {
  const env = serverEnv();
  const domain = env.FONBNK_USER_EMAIL_DOMAIN ?? new URL(clientEnv.NEXT_PUBLIC_APP_URL).hostname;
  return `w-${createHash("sha256").update(payer.toLowerCase()).digest("hex").slice(0, 20)}@${domain}`;
}

/** The sandbox lets each leg's outcome be forced; production never offers these fields. */
function sandboxFields(quote: FonbnkQuote, force: "success" | "payout_failed"): Record<string, unknown> {
  const fields: Record<string, unknown> = {};
  for (const field of [...(quote.deposit.fieldsToCreateOrder ?? []), ...(quote.payout.fieldsToCreateOrder ?? [])]) {
    if (field.key === "depositSandboxForcedFlow") fields[field.key] = "deposit_success";
    if (field.key === "payoutSandboxForcedFlow") fields[field.key] = force === "success" ? "payout_success" : "payout_failed";
  }
  return fields;
}

/** Fonbnk said no to creating the order (a 4xx other than a timeout or rate limit): nothing was bought. */
export class AirtimeRefused extends Error {
  constructor(
    readonly code: string | null,
    message: string,
  ) {
    super(message);
    this.name = "AirtimeRefused";
  }
}

/** True for an answer that means "not done" for sure, rather than "we don't know". */
export function isDefiniteRefusal(error: unknown): error is FonbnkError {
  return error instanceof FonbnkError && error.status >= 400 && error.status < 500 && error.status !== 408 && error.status !== 429;
}

/**
 * Creates and confirms the Fonbnk order for a Todoku order, at a price already taken with airtimeCost. `orderParams`
 * is Todoku's order id, so a crash between creating and recording it is recovered with getOrder({ orderParams })
 * instead of buying twice. Throws AirtimeRefused when Fonbnk definitely made nothing; any other error is unknown.
 */
export async function createAirtimeOrder(input: {
  orderId: string;
  service: ServiceEntry;
  phone: string;
  payer: string;
  cost: AirtimeCost;
  /** Sandbox only: make Fonbnk fail the payout, to walk the refund path. */
  forceFailure?: boolean;
}): Promise<FonbnkOrder> {
  const env = serverEnv();
  const { service, cost } = input;
  if (!isFonbnkCountry(service.country)) throw new Error(`${service.id} is not a Fonbnk country`);
  let created: { order: FonbnkOrder };
  try {
    created = await fonbnk.createOrder({
      quoteId: cost.quote.quoteId,
      userEmail: fonbnkUserEmail(input.payer),
      userCountryIsoCode: service.country,
      userIp: env.FONBNK_USER_IP,
      deposit: MERCHANT_BALANCE,
      payout: { ...airtimeLeg(service), amount: cost.payoutAmount },
      fieldsToCreateOrder: {
        phoneNumber: input.phone,
        carrierCode: service.providerServiceId,
        ...(env.FONBNK_ENV === "sandbox" ? sandboxFields(cost.quote, input.forceFailure ? "payout_failed" : "success") : {}),
      },
      orderParams: input.orderId,
      webhookUrl: `${new URL(clientEnv.NEXT_PUBLIC_APP_URL).origin}/api/webhooks/fonbnk`,
    });
  } catch (error) {
    if (isDefiniteRefusal(error)) throw new AirtimeRefused(error.code, error.message);
    throw error;
  }
  return confirmIfWaiting(created.order);
}

/** A merchant-balance order still waiting for our confirmation gets it (the balance is the deposit). */
export async function confirmIfWaiting(order: FonbnkOrder): Promise<FonbnkOrder> {
  if (order.status !== "deposit_awaiting") return order;
  try {
    const answer = await fonbnk.confirmOrder(order._id);
    return "order" in answer ? answer.order : answer;
  } catch (error) {
    // Confirming twice is a 400; whatever happened, the status check reads the truth next.
    if (error instanceof FonbnkError && error.status === 400) return (await fonbnk.getOrder({ orderId: order._id })) ?? order;
    throw error;
  }
}

/** The Fonbnk order behind a Todoku order: by Fonbnk's id when known, else by Todoku's own reference. */
export async function findAirtimeOrder(todokuOrderId: string, fonbnkOrderId: string | null): Promise<FonbnkOrder | null> {
  return fonbnkOrderId ? fonbnk.getOrder({ orderId: fonbnkOrderId }) : fonbnk.getOrder({ orderParams: todokuOrderId });
}

/** USD in the merchant balance (the Fonbnk float), or null when Fonbnk isn't reachable. */
export async function merchantBalanceUsd(): Promise<number | null> {
  try {
    const balances = await fonbnk.merchantBalances();
    const usd = Number(balances.USD ?? 0);
    return Number.isFinite(usd) ? usd : null;
  } catch {
    return null;
  }
}
