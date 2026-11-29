import { describe, expect, it } from "vitest";

import { QIE_CHAIN_ID } from "@/config/qie";

import { coverSteps } from "../cover";
import { FAR, planFor, QIE_SIDE } from "../pairs";
import type { Token } from "../tokens";

const USDT_ARB: Token = { chainId: 42161, address: "0xfd086bc7cd5c481dcc9c85ebe478a1c0b69fcbb9", symbol: "USDT", name: "Tether", decimals: 6 };

describe("one fee cover pays for every token-spending step a route signs on that chain", () => {
  it("QUSDC out: the redeem and the burn, both on QIE", () => {
    const legs = planFor(QIE_SIDE[2], FAR.usdc)!;
    expect(coverSteps(legs, QIE_CHAIN_ID)).toEqual(["qusdc-redeem", "qie-bridge"]);
  });
  it("USDT on Arbitrum into wUSDT.eth: Relay's deposit there, the lock on Ethereum", () => {
    const legs = planFor(USDT_ARB, QIE_SIDE[6])!;
    expect(coverSteps(legs, 42161)).toEqual(["source"]);
    expect(coverSteps(legs, 1)).toEqual(["lock"]);
  });
  it("native inputs keep their own fee: QIE out needs no cover on QIE", () => {
    expect(coverSteps(planFor(QIE_SIDE[0], FAR.usdc)!, QIE_CHAIN_ID)).toEqual([]);
    expect(coverSteps(planFor(QIE_SIDE[0], QIE_SIDE[1])!, QIE_CHAIN_ID)).toEqual([]);
  });
  it("QUSDC in: the mint on QIE after the bridge lands", () => {
    expect(coverSteps(planFor(FAR.usdc, QIE_SIDE[2])!, QIE_CHAIN_ID)).toEqual(["qusdc-mint"]);
  });
});
