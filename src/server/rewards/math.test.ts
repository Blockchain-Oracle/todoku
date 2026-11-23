import { describe, expect, it } from "vitest";

import { REWARDS } from "@/config/constants";

import { cashbackLocal, commissionLocal, referralLocal, tierFor, withinCaps } from "./math";

describe("rewards arithmetic", () => {
  it("takes the margin from the order's snapshot: percent, capped percent, or flat", () => {
    expect(commissionLocal({ commission: 0.03 }, 1_000)).toBe(30);
    expect(commissionLocal({ commission: 0.01, commissionCap: 1_500 }, 500_000)).toBe(1_500);
    expect(commissionLocal({ commission: 0, commissionFlat: 100 }, 2_700)).toBe(100);
    expect(commissionLocal({}, 1_000)).toBe(0);
  });

  it("pays a share of the margin, times the QIE ID multiplier, never more than the order makes", () => {
    expect(cashbackLocal(30, 1)).toBe(7.5);
    expect(cashbackLocal(30, 2)).toBe(15);
    expect(cashbackLocal(30, 2) + referralLocal(30)).toBeLessThan(30);
    expect(cashbackLocal(100_000, 2)).toBe(REWARDS.perOrderMaxLocal);
    expect(cashbackLocal(0.01, 1)).toBe(0); // rounds down to the kobo
  });

  it("ranks tiers: verified beats a premium name beats everyone", () => {
    expect(tierFor({ isPaidId: false, verified: false })).toEqual({ tier: "default", multiplier: 1 });
    expect(tierFor({ isPaidId: true, verified: false })).toEqual({ tier: "paidId", multiplier: 1.5 });
    expect(tierFor({ isPaidId: true, verified: true })).toEqual({ tier: "verified", multiplier: 2 });
  });

  it("fits a reward under the wallet's and the programme's daily caps", () => {
    expect(withinCaps(10, 0, 0)).toBe(10);
    expect(withinCaps(10, REWARDS.perWalletDailyLocal - 4, 0)).toBe(4);
    expect(withinCaps(10, REWARDS.perWalletDailyLocal, 0)).toBe(0);
    expect(withinCaps(10, 0, REWARDS.programDailyLocal - 1)).toBe(1);
  });
});
