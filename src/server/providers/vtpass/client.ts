import { serverEnv } from "@/config/env";

/**
 * VTpass HTTP client (rails-integration.md §1.1–1.4).
 * GET requests send `api-key` + `public-key`; POST requests send `api-key` + `secret-key`.
 * Network errors and timeouts return `{ ok: false }` with no body: the caller treats them as pending.
 */

const BASE_URLS = {
  sandbox: "https://sandbox.vtpass.com/api/",
  live: "https://vtpass.com/api/",
} as const;

/** VTpass gives no rate limits or latency guarantees; a slow vend should still come back as "pending". */
const REQUEST_TIMEOUT_MS = 45_000;

export class VtpassNotConfiguredError extends Error {
  constructor() {
    super("VTpass keys are not configured");
    this.name = "VtpassNotConfiguredError";
  }
}

export interface VtpassResponse {
  ok: boolean;
  status: number | null;
  body: unknown;
  error?: string;
}

function credentials() {
  const env = serverEnv();
  if (!env.VTPASS_API_KEY || !env.VTPASS_PUBLIC_KEY || !env.VTPASS_SECRET_KEY) {
    throw new VtpassNotConfiguredError();
  }
  return {
    baseUrl: BASE_URLS[env.VTPASS_ENV],
    apiKey: env.VTPASS_API_KEY,
    publicKey: env.VTPASS_PUBLIC_KEY,
    secretKey: env.VTPASS_SECRET_KEY,
  };
}

export function isVtpassConfigured(): boolean {
  const env = serverEnv();
  return Boolean(env.VTPASS_API_KEY && env.VTPASS_PUBLIC_KEY && env.VTPASS_SECRET_KEY);
}

async function request(method: "GET" | "POST", path: string, payload?: Record<string, unknown>): Promise<VtpassResponse> {
  const { baseUrl, apiKey, publicKey, secretKey } = credentials();
  const url = new URL(path, baseUrl);
  const headers: Record<string, string> = { "api-key": apiKey, accept: "application/json" };
  if (method === "GET") {
    headers["public-key"] = publicKey;
    for (const [key, value] of Object.entries(payload ?? {})) url.searchParams.set(key, String(value));
  } else {
    headers["secret-key"] = secretKey;
    headers["content-type"] = "application/json";
  }

  try {
    const response = await fetch(url, {
      method,
      headers,
      body: method === "POST" ? JSON.stringify(payload ?? {}) : undefined,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      cache: "no-store",
    });
    const text = await response.text();
    let body: unknown = null;
    try {
      body = text ? JSON.parse(text) : null;
    } catch {
      body = null;
    }
    return { ok: response.ok, status: response.status, body };
  } catch (error) {
    return { ok: false, status: null, body: null, error: error instanceof Error ? error.name : "network_error" };
  }
}

export interface PayParams {
  requestId: string;
  serviceId: string;
  amount: number;
  /** The phone number VTpass records (and may SMS); for airtime it is also the recipient. */
  phone: string;
  billersCode?: string;
  variationCode?: string;
  subscriptionType?: "change" | "renew";
  quantity?: number;
}

export const vtpass = {
  serviceCategories: () => request("GET", "service-categories"),
  services: (identifier: string) => request("GET", "services", { identifier }),
  variations: (serviceId: string) => request("GET", "service-variations", { serviceID: serviceId }),
  balance: () => request("GET", "balance"),

  verify: (serviceId: string, billersCode: string, type?: string) =>
    request("POST", "merchant-verify", { serviceID: serviceId, billersCode, ...(type ? { type } : {}) }),

  pay: (p: PayParams) =>
    request("POST", "pay", {
      request_id: p.requestId,
      serviceID: p.serviceId,
      amount: p.amount,
      phone: p.phone,
      ...(p.billersCode ? { billersCode: p.billersCode } : {}),
      ...(p.variationCode ? { variation_code: p.variationCode } : {}),
      ...(p.subscriptionType ? { subscription_type: p.subscriptionType } : {}),
      ...(p.quantity ? { quantity: p.quantity } : {}),
    }),

  requery: (requestId: string) => request("POST", "requery", { request_id: requestId }),
};

/** `GET balance` → naira balance, or null when the response is not the documented shape. */
export function parseBalance(body: unknown): number | null {
  const contents = (body as { contents?: { balance?: unknown } } | null)?.contents;
  const balance = Number(contents?.balance);
  return Number.isFinite(balance) ? balance : null;
}
