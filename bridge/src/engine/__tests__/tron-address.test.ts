import { describe, expect, it } from "vitest";

import { tronFromEvm, tronHex } from "../tron-address";

describe("Tron addresses from the fee-cover key (one secp256k1 key, two address forms)", () => {
  it("derives the Tron address of an EVM address", () => {
    expect(tronFromEvm("0xdA5e9DD839F057E3AA68c0B15dACC681Be32B8c1")).toBe("TVsqexFAPpEQyd1QMcsaBTbyJjdC8GMQHD");
  });
  it("reads a Tron address back as the full node's hex, checksum checked", () => {
    expect(tronHex("TVsqexFAPpEQyd1QMcsaBTbyJjdC8GMQHD")).toBe("41da5e9dd839f057e3aa68c0b15dacc681be32b8c1");
    expect(tronHex("TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t")).toBe("41a614f803b6fd780986a42c78ec9c7f77e6ded13c");
    expect(() => tronHex("TVsqexFAPpEQyd1QMcsaBTbyJjdC8GMQHE")).toThrow();
  });
});
