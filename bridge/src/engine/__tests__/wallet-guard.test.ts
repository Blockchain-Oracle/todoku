import { describe, expect, it } from "vitest";

import { checkWallet, isDelegationDesignator } from "../wallet-guard";

const QIE = 1990;
const designator = `0xef0100${"ab".repeat(20)}` as const;

describe("wallet guard", () => {
  it("allows a plain wallet everywhere", () => {
    expect(checkWallet({ 1: "0x", 56: "0x", [QIE]: "0x" }, QIE)).toEqual({ ok: true });
  });
  it("allows an EIP-7702 delegated EOA on BNB Chain and Ethereum", () => {
    expect(isDelegationDesignator(designator)).toBe(true);
    expect(checkWallet({ 1: designator, 56: designator, [QIE]: "0x" }, QIE)).toEqual({ ok: true });
  });
  it("blocks a contract wallet on a source chain", () => {
    expect(checkWallet({ 1: "0x6080604052", 56: "0x", [QIE]: "0x" }, QIE)).toEqual({ ok: false, condition: "contract-wallet", chainId: 1 });
  });
  it("blocks any code on QIE, even a delegation", () => {
    expect(checkWallet({ 56: "0x", [QIE]: designator }, QIE)).toEqual({ ok: false, condition: "contract-wallet", chainId: QIE });
  });
  it("ignores failed reads", () => {
    expect(checkWallet({ 56: undefined, [QIE]: "0x" }, QIE)).toEqual({ ok: true });
  });
});
