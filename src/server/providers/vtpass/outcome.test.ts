import { describe, expect, it } from "vitest";

import { classifyVtpass, cleanSecret } from "./outcome";
import { buildRequestId, isRequestIdFromPastDay, lagosStamp } from "./request-id";

const today = new Date("2026-11-20T15:30:00Z"); // 16:30 in Lagos
const requestId = buildRequestId(today);
const pay = { source: "pay" as const, requiresSecret: false, requestId, now: today };

describe("VTpass request ids", () => {
  it("start with the Lagos date and time", () => {
    expect(lagosStamp(today)).toBe("202611201630");
    expect(requestId.startsWith("202611201630")).toBe(true);
    expect(requestId).toMatch(/^\d{12}[a-z0-9]{12}$/);
  });

  it("roll to the next Lagos day at 23:00 UTC", () => {
    expect(lagosStamp(new Date("2026-11-20T23:05:00Z"))).toBe("202611210005");
  });

  it("know when an id belongs to a past day", () => {
    expect(isRequestIdFromPastDay(requestId, today)).toBe(false);
    expect(isRequestIdFromPastDay(requestId, new Date("2026-11-21T08:00:00Z"))).toBe(true);
  });
});

describe("VTpass outcomes", () => {
  it("releases only on inner status delivered", () => {
    const body = { code: "000", content: { transactions: { status: "delivered", transactionId: "t1" } } };
    expect(classifyVtpass(body, pay).kind).toBe("delivered");
  });

  it("treats 000 with initiated or pending as pending", () => {
    for (const status of ["initiated", "pending"]) {
      const body = { code: "000", content: { transactions: { status } } };
      expect(classifyVtpass(body, pay).kind).toBe("pending");
    }
  });

  it("refunds on 016, 091 and inner failed", () => {
    expect(classifyVtpass({ code: "016" }, pay)).toMatchObject({ kind: "failed", reason: "provider_failed" });
    expect(classifyVtpass({ code: "091" }, pay)).toMatchObject({ kind: "failed", reason: "not_processed" });
    const inner = { code: "000", content: { transactions: { status: "failed" } } };
    expect(classifyVtpass(inner, pay).kind).toBe("failed");
  });

  it("marks 040 and inner reversed as reversed", () => {
    expect(classifyVtpass({ code: "040" }, pay).kind).toBe("reversed");
    const webhook = {
      type: "transaction-update",
      data: { code: "040", content: { transactions: { status: "reversed" } } },
    };
    expect(classifyVtpass(webhook, { ...pay, source: "webhook" }).kind).toBe("reversed");
  });

  it("keeps processing, timeouts and unknown codes pending", () => {
    expect(classifyVtpass({ code: "099" }, pay)).toMatchObject({ kind: "pending", reason: "processing" });
    expect(classifyVtpass(null, pay).kind).toBe("pending");
    expect(classifyVtpass({ code: "777" }, pay).kind).toBe("pending");
  });

  it("never refunds a possible duplicate without a requery", () => {
    expect(classifyVtpass({ code: "014" }, pay)).toMatchObject({ kind: "pending", reason: "duplicate" });
    expect(classifyVtpass({ code: "019" }, pay)).toMatchObject({ kind: "pending", reason: "duplicate" });
  });

  it("refunds validation errors on pay but not on requery", () => {
    expect(classifyVtpass({ code: "011" }, pay)).toMatchObject({ kind: "failed", reason: "invalid_request" });
    expect(classifyVtpass({ code: "013" }, pay)).toMatchObject({ kind: "failed", reason: "below_minimum" });
    expect(classifyVtpass({ code: "011" }, { ...pay, source: "requery" }).kind).toBe("pending");
  });

  it("flags an empty float", () => {
    expect(classifyVtpass({ code: "018" }, pay)).toMatchObject({ kind: "failed", floatEmpty: true });
    expect(classifyVtpass({ code: "018" }, { ...pay, source: "requery" })).toMatchObject({
      kind: "pending",
      floatEmpty: true,
    });
  });

  it("treats 015 as failed only after the Lagos day has passed", () => {
    const requery = { ...pay, source: "requery" as const };
    expect(classifyVtpass({ code: "015" }, requery).kind).toBe("pending");
    expect(classifyVtpass({ code: "015" }, { ...requery, now: new Date("2026-11-21T09:00:00Z") }).kind).toBe("failed");
  });

  it("requires a token before an electricity order counts as delivered", () => {
    const ctx = { ...pay, requiresSecret: true };
    const noToken = {
      code: "000",
      token: "Token : N/A",
      content: { transactions: { status: "delivered" } },
    };
    expect(classifyVtpass(noToken, ctx).kind).toBe("pending");
    const withToken = {
      code: "000",
      token: "Token : 26362054405982757802",
      units: "79.9 kWh",
      content: { transactions: { status: "delivered" } },
    };
    expect(classifyVtpass(withToken, ctx)).toMatchObject({
      kind: "delivered",
      secret: "26362054405982757802",
      units: "79.9 kWh",
    });
  });

  it("reads PINs and WAEC cards", () => {
    expect(cleanSecret("Pin : 3678251321392432")).toBe("3678251321392432");
    const waec = {
      code: "000",
      cards: [{ Serial: "WRN1", Pin: "1234" }],
      content: { transactions: { status: "delivered" } },
    };
    expect(classifyVtpass(waec, { ...pay, requiresSecret: true }).secret).toBe("WRN1:1234");
  });
});
