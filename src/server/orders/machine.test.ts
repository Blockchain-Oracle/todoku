import { describe, expect, it } from "vitest";

import {
  ESCROWED_STATUSES,
  IllegalTransitionError,
  ORDER_STATUSES,
  TERMINAL_STATUSES,
  TRANSITIONS,
  assertTransition,
  canTransition,
} from "./machine";

describe("order state machine", () => {
  it("covers every status in the transition table", () => {
    expect(Object.keys(TRANSITIONS).sort()).toEqual([...ORDER_STATUSES].sort());
  });

  it("follows the happy path", () => {
    const path = ["quoted", "awaiting_payment", "held", "delivering", "delivered", "released"] as const;
    for (let i = 0; i < path.length - 1; i++) {
      expect(canTransition(path[i], path[i + 1])).toBe(true);
    }
  });

  it("refunds a failed delivery", () => {
    expect(canTransition("delivering", "failed")).toBe(true);
    expect(canTransition("failed", "refunded")).toBe(true);
  });

  it("never refunds straight from delivering (pending is not failed)", () => {
    expect(canTransition("delivering", "refunded")).toBe(false);
  });

  it("never releases without a confirmed delivery", () => {
    for (const from of ORDER_STATUSES) {
      if (from !== "delivered") expect(canTransition(from, "released")).toBe(false);
    }
  });

  it("lets the payer reclaim from any state where money is still in the escrow", () => {
    for (const from of ["held", "delivering", "needs_review", "failed"] as const) {
      expect(canTransition(from, "reclaimed")).toBe(true);
    }
    expect(canTransition("released", "reclaimed")).toBe(false);
  });

  it("handles late outcomes", () => {
    expect(canTransition("released", "reversed")).toBe(true);
    expect(canTransition("reversed", "refunded")).toBe(true);
    expect(canTransition("refunded", "delivered_after_refund")).toBe(true);
    expect(canTransition("reclaimed", "delivered_after_refund")).toBe(true);
  });

  it("accepts a payment that lands after the quote was marked expired", () => {
    expect(canTransition("expired", "held")).toBe(true);
  });

  it("throws on illegal moves", () => {
    expect(() => assertTransition("released", "refunded")).toThrow(IllegalTransitionError);
    expect(() => assertTransition("quoted", "delivered")).toThrow(IllegalTransitionError);
  });

  it("marks terminal and escrowed states consistently", () => {
    for (const status of TERMINAL_STATUSES) {
      expect(ESCROWED_STATUSES.has(status)).toBe(false);
    }
  });
});
