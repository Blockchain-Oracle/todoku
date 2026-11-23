import { describe, expect, it } from "vitest";

import { classifyVtpass, cleanSecret, deliveryMismatch, redactSecrets } from "./outcome";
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

  // Real VTpass sandbox answers, 2026-11-23 (scratchpad s06 probes).
  it("reads a WAEC order's cards, not the long purchased_code string", () => {
    const body = {
      code: "000",
      content: { transactions: { status: "delivered", quantity: 2 } },
      purchased_code: "Serial No:WRN182135587, pin: 373820665258||Serial No:WRN182135588, pin: 373827897584",
      cards: [
        { Serial: "WRN182135587", Pin: "373820665258" },
        { Serial: "WRN182135588", Pin: "373827897584" },
      ],
    };
    const result = classifyVtpass(body, { ...pay, requiresSecret: true });
    expect(result.kind).toBe("delivered");
    expect(result.vault).toEqual({
      token: null,
      kcts: [],
      resetToken: null,
      configureToken: null,
      pins: [
        { serial: "WRN182135587", pin: "373820665258" },
        { serial: "WRN182135588", pin: "373827897584" },
      ],
    });
    expect(result.secret).toBe("WRN182135587:373820665258, WRN182135588:373827897584");
  });

  it("keeps a prepaid token with its receipt details and drops N/A key-change codes", () => {
    const body = {
      code: "000",
      content: { transactions: { status: "delivered" } },
      purchased_code: "Token : 26362054405982757802",
      token: "Token : 26362054405982757802",
      tokenAmount: 1860.47,
      units: "79.9 kWh",
      tariff: "R2 SINGLE PHASE RESIDENTIAL",
      debtAmount: 0,
      taxAmount: 0,
      exchangeReference: "40532461",
      kct1: "N/A",
      kct2: "N/A",
      resetToken: "N/A",
    };
    const result = classifyVtpass(body, { ...pay, requiresSecret: true });
    expect(result.vault).toMatchObject({ token: "26362054405982757802", kcts: [], resetToken: null });
    expect(result.details).toMatchObject({
      units: "79.9 kWh",
      tokenAmount: 1860.47,
      debtAmount: 0,
      tariff: "R2 SINGLE PHASE RESIDENTIAL",
      exchangeReference: "40532461",
    });
  });

  it("finds the token and key-change codes inside a requery's extras", () => {
    const body = {
      code: "000",
      content: {
        transactions: {
          status: "delivered",
          extras: { token: "Token : 1111 2222 3333 4444 5555", kct1: "7777", kct2: "8888", units: "12 kWh" },
        },
      },
    };
    const result = classifyVtpass(body, { ...pay, source: "requery", requiresSecret: true });
    expect(result.kind).toBe("delivered");
    expect(result.vault?.token).toBe("1111 2222 3333 4444 5555");
    expect(result.vault?.kcts).toEqual(["7777", "8888"]);
    expect(result.units).toBe("12 kWh");
  });

  it("delivers a postpaid payment without a token", () => {
    const body = {
      code: "000",
      content: { transactions: { status: "delivered" } },
      purchased_code: "",
      customerName: "NP NGEMA",
      exchangeReference: "0971120581015673",
      balance: null,
    };
    const result = classifyVtpass(body, { ...pay, requiresSecret: false });
    expect(result.kind).toBe("delivered");
    expect(result.vault).toBeNull();
    expect(result.details?.exchangeReference).toBe("0971120581015673");
  });

  it("holds a delivery whose charge or PIN count doesn't match the order", () => {
    const waec = { amountLocal: "2700.00", quantity: 3, kind: "exam" };
    const pins = (n: number) => ({ token: null, kcts: [], resetToken: null, configureToken: null, pins: Array.from({ length: n }, (_, i) => ({ serial: `S${i}`, pin: `${i}` })) });
    expect(deliveryMismatch(waec, { charged: 2700, vault: pins(3) })).toBeNull();
    expect(deliveryMismatch(waec, { charged: 8100, vault: pins(3) })).toEqual({ charged: 8100, expected: 2700 });
    expect(deliveryMismatch(waec, { charged: 2700, vault: pins(1) })).toEqual({ pins: 1, quantity: 3 });
    expect(deliveryMismatch({ amountLocal: "2000.00", quantity: null, kind: "electricity" }, { charged: null, vault: null })).toBeNull();
    const body = { code: "000", content: { transactions: { status: "delivered", amount: "2000" } } };
    expect(classifyVtpass(body, { ...pay, requiresSecret: false }).charged).toBe(2000);
  });

  it("strips tokens and PINs from a stored webhook body", () => {
    const body = { type: "transaction-update", data: { purchased_code: "Token : 1", token: "Token : 1", cards: [{ Pin: "9" }], content: { transactions: { extras: { kct1: "7" }, amount: 5 } } } };
    expect(JSON.stringify(redactSecrets(body))).not.toMatch(/Token : 1|"9"|"7"/);
    expect((redactSecrets(body) as { data: { content: { transactions: { amount: number } } } }).data.content.transactions.amount).toBe(5);
  });
});

