import { parseEther } from "viem";
import { describe, expect, it } from "vitest";

import { feeText, maxText } from "../amounts";
import { fitAmount } from "../route";

describe("number rules: minimums round up, maximums round down", () => {
  it("a fee is shown rounded up to two significant digits", () => {
    expect(feeText(parseEther("0.000123"))).toBe("0.00013");
    expect(feeText(parseEther("0.0004"))).toBe("0.0004");
    expect(feeText(0n)).toBe("0");
  });
  it("the most you can send is rounded down to four significant digits", () => {
    expect(maxText(parseEther("0.0123456"))).toBe("0.01234");
    expect(maxText(parseEther("1.99999"))).toBe("1.999");
    expect(maxText(0n)).toBeNull();
  });
  it("a size fix fits with 2% room and never overshoots", () => {
    const fit = fitAmount({ amount: 1000, decimals: 6, symbol: "USDC" }, 0.5);
    expect(fit).toBe("490");
    expect(Number(fitAmount({ amount: 0.5, decimals: 18, symbol: "ETH" }, 0.3))).toBeLessThanOrEqual(0.5 * 0.3);
    expect(fitAmount({ amount: 10, decimals: 6, symbol: "USDC" }, 1.2)).toBeNull();
  });
});
