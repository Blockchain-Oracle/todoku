import { describe, expect, it } from "vitest";

import { legState } from "../legs";

const leg = (over: Partial<{ kind: string; state: string; arrived: string; tx: string | null }>) => ({ kind: "relay", state: "pending", tx: null, ...over });

describe("legState (B1: a sent leg is never treated as landed)", () => {
  it("pending without a tx", () => expect(legState(leg({}))).toBe("pending"));
  it("sent once the tx is in, even if the old record said done", () => {
    expect(legState(leg({ state: "sent", tx: "0xabc" }))).toBe("sent");
    expect(legState(leg({ state: "done", tx: "0xabc" }))).toBe("sent");
    expect(legState(leg({ kind: "bridge", state: "done", tx: "0xabc" }))).toBe("sent");
  });
  it("landed only with what arrived, or for one atomic tx on QIE", () => {
    expect(legState(leg({ state: "done", tx: "0xabc", arrived: "100" }))).toBe("landed");
    expect(legState(leg({ state: "landed", tx: "0xabc", arrived: "100" }))).toBe("landed");
    expect(legState(leg({ kind: "dex", state: "done", tx: "0xabc" }))).toBe("landed");
    expect(legState(leg({ kind: "wrap", state: "done", tx: "0xabc" }))).toBe("landed");
  });
});
