import { describe, expect, it } from "vitest";

import type { StepView } from "../use-runner";
import { whereItStands } from "../where";

const step = (over: Partial<StepView>): StepView => ({ id: "x", label: "Step", chainId: 8453, who: "you", state: "preview", ...over });

describe("where a transfer stands (who holds it, safe to close, cancel)", () => {
  it("before the first signature: still in the wallet, keep the tab, cancel by rejecting", () => {
    const w = whereItStands([step({ id: "deposit", state: "active" }), step({ id: "fill", who: "wait" })], "running", false);
    expect(w.line).toMatch(/Still in your wallet on Base/);
    expect(w.safeToClose).toBe(false);
    expect(w.canCancel).toBe(true);
  });
  it("while Relay moves it and the server has the record: safe to close, no cancel", () => {
    const w = whereItStands([step({ id: "deposit", state: "done", tx: "0x1" }), step({ id: "fill", who: "wait", state: "progress", etaBy: "Relay", label: "Relay moves it to BNB Chain", startedAt: 1 })], "running", true);
    expect(w.line).toBe("Relay has it · landing on Base");
    expect(w.safeToClose).toBe(true);
    expect(w.canCancel).toBe(false);
  });
  it("never safe to close while a signature is next", () => {
    const w = whereItStands([step({ id: "deposit", state: "done", tx: "0x1" }), step({ id: "burn", state: "active", chainId: 56 })], "running", true);
    expect(w.safeToClose).toBe(false);
    expect(w.line).toMatch(/your signature is next/);
  });
  it("a stop after money moved says it waits at your own address", () => {
    const w = whereItStands([step({ id: "deposit", state: "done", tx: "0x1" }), step({ id: "burn", state: "failed", label: "Release your QIE" })], "failed", true);
    expect(w.line).toMatch(/your money waits at your own address/);
  });
});
