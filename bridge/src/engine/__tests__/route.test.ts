import { describe, expect, it } from "vitest";

import base2bsc from "../routers/__fixtures__/relay-legacy-base-usdc-bsc-wqie.json";
import base2eth from "../routers/__fixtures__/relay-legacy-base-usdc-eth-wqie.json";
import { parseRelayQuote } from "../routers/relay";
import { composeRoute, type LaneSnapshot, rankRoutes } from "../route";

const open: LaneSnapshot = {
  bsc: { paused: false, feeBps: 0, reserveQie: 22_803 },
  eth: { reserveQie: 22_831, inLeftQie: 10_000, resetsInSeconds: 3_600 },
};

describe("routes into QIE", () => {
  it("BNB Chain lane: QIE out equals WQIE in (0 fee), 3 signatures (approve, deposit, burn)", () => {
    const r = composeRoute(parseRelayQuote(base2bsc, "bsc"), open);
    expect(r.qieOut).toBe(119960074200484033825n);
    expect(r.signatures).toBe(3);
    expect(r.conditions).toEqual([]);
  });
  it("Ethereum lane takes QIE's 0.1% fee", () => {
    const r = composeRoute(parseRelayQuote(base2eth, "eth"), open);
    expect(r.qieOut).toBe(118476214934732547433n - 118476214934732547433n / 1000n);
  });
  it("ranks by QIE kept and tags the best", () => {
    const [first, second] = rankRoutes([composeRoute(parseRelayQuote(base2eth, "eth"), open), composeRoute(parseRelayQuote(base2bsc, "bsc"), open)]);
    expect(first.lane).toBe("bsc");
    expect(first.tags).toContain("best");
    expect(second.tags).not.toContain("best");
  });
  it("refuses the Ethereum lane when today's allowance is short, and a paused BNB Chain lane", () => {
    const tight: LaneSnapshot = { bsc: { paused: true, feeBps: 0, reserveQie: 22_803 }, eth: { reserveQie: 22_831, inLeftQie: 100, resetsInSeconds: 7_200 } };
    expect(composeRoute(parseRelayQuote(base2eth, "eth"), tight).conditions.map((c) => c.id)).toEqual(["eth-cap"]);
    expect(composeRoute(parseRelayQuote(base2bsc, "bsc"), tight).conditions.map((c) => c.id)).toEqual(["lane-paused"]);
  });
});
