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
  units: string | null;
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

function extractSecret(body: Json, transactions: Json | null): string | null {
  const extras = obj(transactions?.extras);
  const cards = Array.isArray(body.cards) ? (body.cards as unknown[]) : null;
  const fromCards =
    cards && cards.length
      ? cards
          .map((c) => {
            const card = obj(c);
            return card ? `${str(card.Serial) ?? ""}:${str(card.Pin) ?? ""}` : "";
          })
          .filter(Boolean)
          .join(", ")
      : null;
  return (
    cleanSecret(str(body.token)) ??
    cleanSecret(str(body.Pin)) ??
    cleanSecret(str(body.purchased_code)) ??
    cleanSecret(str(extras?.token)) ??
    cleanSecret(fromCards)
  );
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
    units: null,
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
  const secret = extractSecret(body, transactions);
  const units = str(body.units) ?? str(obj(transactions?.extras)?.units);
  const base = { code, innerStatus, transactionId, secret, units };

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
