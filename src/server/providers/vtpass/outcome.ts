import { isRequestIdFromPastDay } from "./request-id";

/**
 * Turns a VTpass `pay` / `requery` / webhook body into one of four outcomes (rails-integration.md §1.6–1.7).
 *
 * - delivered: only `content.transactions.status === "delivered"` (plus a token for prepaid electricity and PINs).
 * - failed:    016, 091, inner "failed", and request-validation codes on `pay`. Safe to refund.
 * - reversed:  040 / inner "reversed": VTpass bounced it back to our wallet.
 * - pending:   everything else (099, initiated, pending, timeouts, empty or unknown bodies). Requery; never re-pay.
 *
 * `015` (invalid request id on requery) is pending on the same Lagos day, and failed once the id's date has
 * passed: an old id can never be submitted again (`085`), so "no record" then proves nothing was sent (D23).
 */

export type VtpassOutcomeKind = "delivered" | "failed" | "reversed" | "pending";

/** Why an outcome happened, in our own words (the UI maps these to copy; raw codes stay with operators). */
export type VtpassReason =
  | "delivered"
  | "provider_failed"
  | "not_processed"
  | "reversed"
  | "invalid_request"
  | "below_minimum"
  | "above_maximum"
  | "float_empty"
  | "account_problem"
  | "biller_down"
  | "duplicate"
  | "processing"
  | "no_record"
  | "unknown";

export interface VtpassOutcome {
  kind: VtpassOutcomeKind;
  reason: VtpassReason;
  code: string | null;
  innerStatus: string | null;
  /** Electricity token, exam PIN or similar; never logged or shown publicly. */
  secret: string | null;
  /** The token with everything else the buyer needs to enter or keep (key-change codes, PIN cards). Secret. */
  vault: DeliveryVault | null;
  /** Receipt details that are not secret: units, debt taken, tariff. */
  details: DeliveryDetails | null;
  units: string | null;
  /** What VTpass says it charged for the whole order (`content.transactions.amount`), when it says. */
  charged: number | null;
  transactionId: string | null;
  /** True when this response means our provider float is empty (pause the category before taking money). */
  floatEmpty: boolean;
}

export interface OutcomeContext {
  /** Which call produced the body. Validation codes only mean "failed" on `pay`. */
  source: "pay" | "requery" | "webhook";
  /** Products that must return a token or PIN before they count as delivered. */
  requiresSecret: boolean;
  requestId: string;
  now?: Date;
}

const VALIDATION_CODES = new Set(["010", "011", "012", "031", "032", "028", "087", "023", "021", "022", "024"]);
const BILLER_DOWN_CODES = new Set(["030", "034", "035", "083"]);

type Json = Record<string, unknown>;

function obj(value: unknown): Json | null {
  return value && typeof value === "object" ? (value as Json) : null;
}

function str(value: unknown): string | null {
  if (typeof value === "string") return value;
  if (typeof value === "number") return String(value);
  return null;
}

/** "Token : 2636 2054 …" → "26362054…"; "Token : N/A" → null. */
export function cleanSecret(raw: string | null): string | null {
  if (!raw) return null;
  const value = raw.replace(/^\s*(token|pin)\s*:\s*/i, "").trim();
  if (!value || /^n\/?a$/i.test(value)) return null;
  return value;
}

/** Everything a buyer types into a meter or a results portal. Stored encrypted, shown only to the payer. */
export interface DeliveryVault {
  /** Prepaid token or JAMB PIN. */
  token: string | null;
  /** Key-change tokens: entered before the token after a tariff or key change. */
  kcts: string[];
  resetToken: string | null;
  configureToken: string | null;
  /** WAEC result checker cards. */
  pins: { serial: string | null; pin: string }[];
}

export interface DeliveryDetails {
  units: string | null;
  /** Naira that bought energy, after debt, tax and fixed charges. */
  tokenAmount: number | null;
  debtAmount: number | null;
  taxAmount: number | null;
  fixChargeAmount: number | null;
  tariff: string | null;
  /** The DisCo's own reference for the payment. */
  exchangeReference: string | null;
}

function text(value: unknown): string | null {
  const s = str(value)?.trim();
  return s && !/^n\/?a$/i.test(s) ? s : null;
}

function amount(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/** `pay` puts the extras at the top level; `requery` and webhooks put them in `content.transactions.extras`. */
function field(body: Json, transactions: Json | null, key: string): unknown {
  const top = body[key];
  if (top !== undefined && top !== null && top !== "") return top;
  return obj(transactions?.extras)?.[key] ?? null;
}

export function extractVault(body: Json, transactions: Json | null): DeliveryVault | null {
  const extras = obj(transactions?.extras);
  const cardsRaw = Array.isArray(body.cards) ? body.cards : Array.isArray(extras?.cards) ? (extras.cards as unknown[]) : [];
  const pins = (cardsRaw as unknown[])
    .map((c) => obj(c))
    .filter((c): c is Json => c !== null)
    .map((card) => ({ serial: text(card.Serial), pin: text(card.Pin) ?? "" }))
    .filter((p) => p.pin);
  // With WAEC cards, `purchased_code` is the same PINs as one long string: the cards are the clean copy.
  const token =
    cleanSecret(str(field(body, transactions, "token"))) ??
    cleanSecret(str(field(body, transactions, "Pin"))) ??
    (pins.length ? null : cleanSecret(str(field(body, transactions, "purchased_code"))));
  if (!token && !pins.length) return null;
  const kcts = ["kct1", "kct2"]
    .map((k) => cleanSecret(str(field(body, transactions, k))))
    .filter((v): v is string => Boolean(v));
  return {
    token,
    kcts,
    resetToken: cleanSecret(str(field(body, transactions, "resetToken"))),
    configureToken: cleanSecret(str(field(body, transactions, "configureToken"))),
    pins,
  };
}

/** The one-line form of a vault: the token, or the WAEC cards as "serial:pin, serial:pin". */
export function vaultSummary(vault: DeliveryVault | null): string | null {
  if (!vault) return null;
  if (vault.token) return vault.token;
  return vault.pins.map((p) => `${p.serial ?? ""}:${p.pin}`).join(", ") || null;
}

export function extractDetails(body: Json, transactions: Json | null): DeliveryDetails | null {
  const details: DeliveryDetails = {
    units: text(field(body, transactions, "units")),
    tokenAmount: amount(field(body, transactions, "tokenAmount")),
    debtAmount: amount(field(body, transactions, "debtAmount")),
    taxAmount: amount(field(body, transactions, "taxAmount")),
    fixChargeAmount: amount(field(body, transactions, "fixChargeAmount")),
    tariff: text(field(body, transactions, "tariff")),
    exchangeReference: text(field(body, transactions, "exchangeReference")),
  };
  return Object.values(details).some((v) => v !== null) ? details : null;
}

function outcome(
  kind: VtpassOutcomeKind,
  reason: VtpassReason,
  fields: Partial<VtpassOutcome> = {},
): VtpassOutcome {
  return {
    kind,
    reason,
    code: null,
    innerStatus: null,
    secret: null,
    vault: null,
    details: null,
    units: null,
    charged: null,
    transactionId: null,
    floatEmpty: false,
    ...fields,
  };
}

export function classifyVtpass(rawBody: unknown, ctx: OutcomeContext): VtpassOutcome {
  // Webhooks wrap the transaction body in { type, data }.
  const top = obj(rawBody);
  const body = ctx.source === "webhook" ? obj(top?.data) : top;
  if (!body) return outcome("pending", "unknown");

  const code = str(body.code);
  const content = obj(body.content);
  const transactions = obj(content?.transactions);
  const innerStatus = str(transactions?.status)?.toLowerCase() ?? null;
  const transactionId = str(transactions?.transactionId);
  const vault = extractVault(body, transactions);
  const secret = vaultSummary(vault);
  const details = extractDetails(body, transactions);
  const units = details?.units ?? null;
  const charged = amount(transactions?.amount);
  const base = { code, innerStatus, transactionId, secret, vault, details, units, charged };

  if (code === "040" || innerStatus === "reversed") return outcome("reversed", "reversed", base);

  if (innerStatus === "delivered" && (code === "000" || code === null)) {
    if (ctx.requiresSecret && !secret) return outcome("pending", "processing", base);
    return outcome("delivered", "delivered", base);
  }

  if (code === "016" || innerStatus === "failed") return outcome("failed", "provider_failed", base);
  if (code === "091") return outcome("failed", "not_processed", base);

  if (code === "018") {
    // Our float is empty. On `pay` nothing was bought, so the order can be refunded.
    return ctx.source === "pay"
      ? outcome("failed", "float_empty", { ...base, floatEmpty: true })
      : outcome("pending", "processing", { ...base, floatEmpty: true });
  }

  if (ctx.source === "pay") {
    if (code === "013") return outcome("failed", "below_minimum", base);
    if (code === "017") return outcome("failed", "above_maximum", base);
    if (code && VALIDATION_CODES.has(code)) {
      const reason = ["021", "022", "023", "024", "028", "087"].includes(code) ? "account_problem" : "invalid_request";
      return outcome("failed", reason, base);
    }
    if (code && BILLER_DOWN_CODES.has(code)) return outcome("failed", "biller_down", base);
    // 014 (id exists) and 019 (likely duplicate) mean a purchase may already exist: requery, never refund blindly.
    if (code === "014" || code === "019") return outcome("pending", "duplicate", base);
  }

  if (code === "015") {
    return isRequestIdFromPastDay(ctx.requestId, ctx.now)
      ? outcome("failed", "no_record", base)
      : outcome("pending", "no_record", base);
  }

  return outcome("pending", code === "099" || code === "089" ? "processing" : "unknown", base);
}

const SECRET_KEYS = new Set(["purchased_code", "token", "Pin", "pin", "cards", "kct1", "kct2", "resetToken", "configureToken"]);

/**
 * A VTpass body with every token, PIN and key-change code removed, for storing as received (webhooks). The
 * secrets live only in the encrypted vault.
 */
export function redactSecrets(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redactSecrets);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(
    Object.entries(value as Json).map(([key, v]) => [key, SECRET_KEYS.has(key) ? "[redacted]" : redactSecrets(v)]),
  );
}

/**
 * Does a "delivered" answer match the order? VTpass's own `transactions.amount` must equal what the escrow holds
 * (to the kobo), and a WAEC order must come back with at least as many cards as were bought. Answers that don't
 * say are not held up.
 */
export function deliveryMismatch(
  order: { amountLocal: string | number; quantity: number | null; kind: string },
  outcome: Pick<VtpassOutcome, "charged" | "vault">,
): { charged?: number; expected?: number; pins?: number; quantity?: number } | null {
  const expected = Number(order.amountLocal);
  if (outcome.charged !== null && Math.abs(outcome.charged - expected) > 0.01) {
    return { charged: outcome.charged, expected };
  }
  const quantity = order.quantity ?? 1;
  const pins = outcome.vault?.pins.length ?? 0;
  if (order.kind === "exam" && pins > 0 && pins < quantity) return { pins, quantity };
  return null;
}
