import { describe, expect, it } from "vitest";

import { FAR, QIE_SIDE } from "@/engine/pairs";
import type { Token } from "@/engine/tokens";

import { adjustPick } from "../adjust";

const [QIE, WQIE, QUSDC, WBNB] = QIE_SIDE;
const USDC_BASE: Token = { chainId: 8453, address: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913", symbol: "USDC", name: "USD Coin", decimals: 6 };
const ETH_ARB: Token = { chainId: 42161, address: "0x0000000000000000000000000000000000000000", symbol: "ETH", name: "Ether", decimals: 18 };

describe("accept-and-adjust (rule 4: the pick is kept, the other side changes, the card says why)", () => {
  it("keeps a pair that works as it is", () => {
    expect(adjustPick("from", USDC_BASE, { from: null, to: QIE })).toEqual({ from: USDC_BASE, to: QIE, notice: null });
    expect(adjustPick("to", WQIE, { from: QIE, to: QUSDC })).toMatchObject({ from: QIE, to: WQIE, notice: null });
  });
  it("puts QIE on the other side when neither side is on QIE", () => {
    const next = adjustPick("to", USDC_BASE, { from: ETH_ARB, to: QIE });
    expect(next).toMatchObject({ from: QIE, to: USDC_BASE });
    expect(next.notice?.text).toMatch(/One side is always on QIE/);
  });
  it("sends WBNB home when it's picked to send on QIE (no QIEDEX pool)", () => {
    const next = adjustPick("from", WBNB, { from: null, to: QIE });
    expect(next).toMatchObject({ from: WBNB, to: FAR.bnb });
    expect(next.notice?.text).toMatch(/goes home as BNB on BNB Chain/);
  });
  it("brings WBNB in from BNB Chain when it's picked to get", () => {
    const next = adjustPick("to", WBNB, { from: QIE, to: QUSDC });
    expect(next).toMatchObject({ from: FAR.bnb, to: WBNB });
  });
  it("holding WBNB and asking for QIE: keeps the pick, clears WBNB, offers to send it home", () => {
    const next = adjustPick("to", QIE, { from: WBNB, to: FAR.bnb });
    expect(next).toMatchObject({ from: null, to: QIE });
    expect(next.notice?.fix).toMatchObject({ kind: "pair", from: WBNB, to: FAR.bnb });
  });
  it("the same token on both sides clears the other side", () => {
    expect(adjustPick("to", QIE, { from: QIE, to: WQIE })).toMatchObject({ from: null, to: QIE });
  });
});
