import { createHash, createHmac, timingSafeEqual } from "node:crypto";

import { FONBNK } from "@/config/constants";
import { serverEnv } from "@/config/env";

/**
 * Fonbnk Merchant API client (S14; rails-integration.md §2, docs.fonbnk.com/server-to-server, read 2026-11-24).
 * Every request is signed: x-signature = base64(HMAC-SHA256(base64-decoded secret, "{ms timestamp}:{path?query}")),
 * over the exact path and query sent. Webhooks are signed differently (see verifyFonbnkWebhook).
 */

const BASE_URLS = {
  sandbox: "https://sandbox-api.fonbnk.com",
  live: "https://api.fonbnk.com",
} as const;

export class FonbnkNotConfiguredError extends Error {
  constructor() {
    super("Fonbnk keys are not configured");
    this.name = "FonbnkNotConfiguredError";
  }
}

/** A Fonbnk error answer: `errorCode` is what to branch on (docs: errors.md). */
export class FonbnkError extends Error {
  constructor(
    readonly status: number,
    readonly code: string | null,
    message: string,
  ) {
    super(message);
    this.name = "FonbnkError";
  }
}

export function isFonbnkConfigured(): boolean {
  const env = serverEnv();
  return Boolean(env.FONBNK_CLIENT_ID && env.FONBNK_SIGNATURE_SECRET && env.FONBNK_WEBHOOK_SECRET);
}

export function signFonbnkRequest(secretBase64: string, timestamp: string, endpoint: string): string {
  return createHmac("sha256", Buffer.from(secretBase64, "base64")).update(`${timestamp}:${endpoint}`, "utf8").digest("base64");
}

/** Webhook check: hex(SHA256(raw body + hex(SHA256(secret)))), over the raw bytes, body first. */
export function verifyFonbnkWebhook(rawBody: string, signature: string | null, secret: string): boolean {
  if (!signature) return false;
  const secretHash = createHash("sha256").update(secret, "utf8").digest("hex");
  const expected = createHash("sha256").update(rawBody, "utf8").update(secretHash, "utf8").digest("hex");
  const a = Buffer.from(signature.trim().toLowerCase());
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

type Query = Record<string, string | number | undefined>;

async function call<T>(method: "GET" | "POST", path: string, options: { query?: Query; body?: unknown } = {}): Promise<T> {
  if (!isFonbnkConfigured()) throw new FonbnkNotConfiguredError();
  const env = serverEnv();
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(options.query ?? {})) if (value !== undefined) params.append(key, String(value));
  const query = params.toString();
  // Sign exactly the string that goes on the wire.
  const endpoint = query ? `${path}?${query}` : path;
  const timestamp = String(Date.now());
  const response = await fetch(`${BASE_URLS[env.FONBNK_ENV]}${endpoint}`, {
    method,
    headers: {
      accept: "application/json",
      "content-type": "application/json",
      "x-client-id": env.FONBNK_CLIENT_ID!,
      "x-timestamp": timestamp,
      "x-signature": signFonbnkRequest(env.FONBNK_SIGNATURE_SECRET!, timestamp, endpoint),
    },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
    signal: AbortSignal.timeout(FONBNK.requestTimeoutMs),
    cache: "no-store",
  });
  const text = await response.text();
  let json: unknown = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  if (!response.ok) {
    const error = (json ?? {}) as { message?: unknown; errorCode?: unknown };
    throw new FonbnkError(
      response.status,
      typeof error.errorCode === "string" ? error.errorCode : null,
      typeof error.message === "string" ? error.message : `Fonbnk answered HTTP ${response.status}`,
    );
  }
  return json as T;
}

// ── Shapes (only the fields Todoku reads; docs: types.md) ──

export interface FonbnkLeg {
  paymentChannel: string;
  currencyType: string;
  currencyCode: string;
  countryIsoCode?: string;
  carrierCode?: string;
  amount?: number;
}

export interface FonbnkCashout {
  amountBeforeFees: number;
  amountAfterFees: number;
  amountBeforeFeesUsd: number;
  amountAfterFeesUsd: number;
  totalChargedFeesUsd?: number;
}

export interface FonbnkField {
  key: string;
  required?: boolean;
  defaultValue?: unknown;
  options?: { value: string; label?: string }[];
}

export interface FonbnkQuote {
  quoteId: string;
  quoteExpiresAt: string;
  deposit: { cashout: FonbnkCashout; fieldsToCreateOrder?: FonbnkField[] };
  payout: { cashout: FonbnkCashout; fieldsToCreateOrder?: FonbnkField[] };
}

export type FonbnkStatus =
  | "deposit_awaiting"
  | "deposit_validating"
  | "deposit_successful"
  | "deposit_invalid"
  | "deposit_canceled"
  | "deposit_expired"
  | "payout_pending"
  | "payout_successful"
  | "payout_failed"
  | "refund_initiated"
  | "refund_pending"
  | "refund_successful"
  | "refund_failed";

export interface FonbnkOrder {
  _id: string;
  status: FonbnkStatus;
  merchantOrderParams?: string;
  createdAt?: string;
  expiresAt?: string;
  deposit?: { cashout?: FonbnkCashout };
  payout?: { cashout?: FonbnkCashout; currencyCode?: string; carrierCode?: string; transaction?: { id?: string } };
}

export interface FonbnkLimits {
  deposit: { min: number; max: number };
  payout: { min: number; max: number; step?: number; supportsDecimals?: boolean };
}

// ── Calls ──

export const fonbnk = {
  orderLimits: (deposit: FonbnkLeg, payout: FonbnkLeg) =>
    call<FonbnkLimits>("GET", "/api/v2/order-limits", {
      query: {
        depositPaymentChannel: deposit.paymentChannel,
        depositCurrencyType: deposit.currencyType,
        depositCurrencyCode: deposit.currencyCode,
        depositCountryIsoCode: deposit.countryIsoCode,
        payoutPaymentChannel: payout.paymentChannel,
        payoutCurrencyType: payout.currencyType,
        payoutCurrencyCode: payout.currencyCode,
        payoutCountryIsoCode: payout.countryIsoCode,
        payoutCarrierCode: payout.carrierCode,
      },
    }),
  quote: (deposit: FonbnkLeg, payout: FonbnkLeg) => call<FonbnkQuote>("POST", "/api/v2/quote", { body: { deposit, payout } }),
  createOrder: (body: {
    quoteId: string;
    userEmail: string;
    userCountryIsoCode: string;
    userIp: string;
    deposit: FonbnkLeg;
    payout: FonbnkLeg;
    fieldsToCreateOrder: Record<string, unknown>;
    orderParams: string;
    webhookUrl?: string;
  }) => call<{ quoteUsed: boolean; order: FonbnkOrder }>("POST", "/api/v2/order", { body }),
  confirmOrder: (orderId: string) =>
    call<FonbnkOrder | { order: FonbnkOrder }>("POST", "/api/v2/order/confirm", { body: { orderId, fieldsToConfirmOrder: {} } }),
  /** One order, by Fonbnk's id or by the reference Todoku set (its own order id). Null when there is none. */
  getOrder: async (by: { orderId: string } | { orderParams: string }): Promise<FonbnkOrder | null> => {
    try {
      const answer = await call<FonbnkOrder | { order: FonbnkOrder }>("GET", "/api/v2/order", { query: by });
      return "order" in answer ? answer.order : answer;
    } catch (error) {
      if (error instanceof FonbnkError && error.status === 404) return null;
      throw error;
    }
  },
  merchantBalances: () => call<Record<string, number>>("GET", "/api/v2/merchant-balance"),
};
