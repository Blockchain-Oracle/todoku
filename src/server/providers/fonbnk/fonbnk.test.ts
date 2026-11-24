import { createHash, createHmac } from "node:crypto";

import { describe, expect, it } from "vitest";

import { FONBNK } from "@/config/constants";

import { normalizeIntlPhone } from "./airtime";
import { type FonbnkOrder, signFonbnkRequest, verifyFonbnkWebhook } from "./client";
import { classifyFonbnk } from "./outcome";

describe("Fonbnk request signing (docs: signing-requests.md)", () => {
  it("signs '{timestamp}:{path?query}' with the base64-decoded secret, base64 out", () => {
    const secret = Buffer.from("todoku-test-secret").toString("base64");
    const endpoint = "/api/v2/order-limits?depositPaymentChannel=merchant_balance&payoutCountryIsoCode=KE";
    const expected = createHmac("sha256", Buffer.from("todoku-test-secret")).update(`1764201600000:${endpoint}`).digest("base64");
    expect(signFonbnkRequest(secret, "1764201600000", endpoint)).toBe(expected);
  });
});

describe("Fonbnk webhook signature (docs: webhooks.md)", () => {
  const secret = "whsec_example";
  const body = '{"event":"order-status-change","data":{"order":{"_id":"o1","status":"payout_successful"}}}';
  const good = createHash("sha256").update(body).update(createHash("sha256").update(secret).digest("hex")).digest("hex");

  it("accepts SHA256(raw body + hex SHA256(secret))", () => {
    expect(verifyFonbnkWebhook(body, good, secret)).toBe(true);
    expect(verifyFonbnkWebhook(body, good.toUpperCase(), secret)).toBe(true);
  });
  it("refuses the wrong order, a changed body, another secret, or no signature", () => {
    const reversed = createHash("sha256").update(createHash("sha256").update(secret).digest("hex")).update(body).digest("hex");
    expect(verifyFonbnkWebhook(body, reversed, secret)).toBe(false);
    expect(verifyFonbnkWebhook(body.replace("payout_successful", "refund_successful"), good, secret)).toBe(false);
    expect(verifyFonbnkWebhook(body, good, "other")).toBe(false);
    expect(verifyFonbnkWebhook(body, null, secret)).toBe(false);
  });
});

describe("Fonbnk status → delivery outcome", () => {
  const sent = new Date("2026-11-24T10:00:00Z");
  const soon = sent.getTime() + 60_000;
  const late = sent.getTime() + (FONBNK.deadEndFailAfterSeconds + 60) * 1000;
  const order = (status: FonbnkOrder["status"], received = 100): FonbnkOrder => ({
    _id: "fb1",
    status,
    payout: { cashout: { amountBeforeFees: 104, amountAfterFees: received, amountBeforeFeesUsd: 0.8, amountAfterFeesUsd: 0.77 } },
  });
  const classify = (o: FonbnkOrder | null, now = soon) => classifyFonbnk(o, { dispatchedAt: sent, amountLocal: 100, now });

  it("releases only on payout_successful", () => {
    expect(classify(order("payout_successful")).kind).toBe("delivered");
    expect(classify(order("payout_successful")).charged).toBeNull();
    for (const s of ["deposit_awaiting", "deposit_validating", "deposit_successful", "payout_pending", "payout_failed"] as const) {
      expect(classify(order(s)).kind).toBe("pending");
    }
  });
  it("holds the money for an operator when the phone got less than bought", () => {
    expect(classify(order("payout_successful", 90)).charged).toBe(90);
  });
  it("refunds once Fonbnk is refunding (it never goes back to paying out)", () => {
    for (const s of ["refund_initiated", "refund_pending", "refund_failed", "refund_successful"] as const) {
      expect(classify(order(s)).kind).toBe("failed");
    }
  });
  it("treats deposit dead ends as pending at first, failed later; an invalid deposit means the balance ran out", () => {
    expect(classify(order("deposit_expired")).kind).toBe("pending");
    expect(classify(order("deposit_expired"), late).kind).toBe("failed");
    const invalid = classify(order("deposit_invalid"), late);
    expect(invalid.kind).toBe("failed");
    expect(invalid.floatEmpty).toBe(true);
  });
  it("no Fonbnk order under our reference: pending, then failed (nothing was bought)", () => {
    expect(classify(null).kind).toBe("pending");
    expect(classify(null, late).kind).toBe("failed");
  });
});

describe("international numbers", () => {
  it("normalises Kenyan and Ghanaian mobiles to Fonbnk's form", () => {
    expect(normalizeIntlPhone("KE", "0712 345 678")).toBe("254712345678");
    expect(normalizeIntlPhone("KE", "+254 112 345 678")).toBe("254112345678");
    expect(normalizeIntlPhone("KE", "712345678")).toBe("254712345678");
    expect(normalizeIntlPhone("GH", "024 123 4567")).toBe("233241234567");
    expect(normalizeIntlPhone("GH", "+233 55 123 4567")).toBe("233551234567");
  });
  it("refuses landlines, short numbers and the wrong country", () => {
    expect(normalizeIntlPhone("KE", "020 123 4567")).toBeNull();
    expect(normalizeIntlPhone("KE", "07123")).toBeNull();
    expect(normalizeIntlPhone("GH", "+254712345678")).toBeNull();
    expect(normalizeIntlPhone("GH", "0312345678")).toBeNull();
  });
});
