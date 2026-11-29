import { describe, expect, it } from "vitest";

import base2bsc from "../__fixtures__/relay-legacy-base-usdc-bsc-wqie.json";
import base2eth from "../__fixtures__/relay-legacy-base-usdc-eth-wqie.json";
import { parseRelayQuote } from "../relay";

describe("Relay quote parsing (keyless /quote, real responses 2026-11-29)", () => {
  it("reads WQIE out, the gas top-up and the steps for Base USDC → BNB Chain", () => {
    const q = parseRelayQuote(base2bsc, "bsc");
    expect(q.amountOut).toBe(119960074200484033825n);
    expect(q.gasTopup?.usd).toBeCloseTo(0.02);
    expect(q.steps.map((s) => s.id)).toEqual(["approve", "deposit"]);
    expect(q.steps.every((s) => s.chainId === 8453 && s.tx?.to.startsWith("0x"))).toBe(true);
    expect(q.requestId).toMatch(/^0x/);
  });
  it("reads a route to Ethereum with no top-up", () => {
    const q = parseRelayQuote(base2eth, "eth");
    expect(q.gasTopup).toBeNull();
    expect(q.totalImpactPct).toBeCloseTo(-1.48);
  });
  it("reads the flat /quote/v3 shape", () => {
    const v3 = { ...base2bsc, steps: base2bsc.steps.map((s) => ({ id: s.id, kind: s.kind, requestId: s.requestId, data: s.items[0].data, check: (s.items[0] as { check?: unknown }).check })) };
    expect(parseRelayQuote(v3, "bsc").steps.map((s) => s.id)).toEqual(["approve", "deposit"]);
  });
});

import permit from "../__fixtures__/relay-permit-base-usdc.json";

describe("Relay gasless USDC (usePermit, real response 2026-11-29)", () => {
  it("reads one signature step with its EIP-712 message and where to post it", () => {
    const q = parseRelayQuote(permit, "bsc");
    expect(q.steps).toHaveLength(1);
    const [step] = q.steps;
    expect(step.kind).toBe("signature");
    expect(step.chainId).toBe(8453);
    expect(step.tx).toBeUndefined();
    expect(step.sign?.primaryType).toBe("ReceiveWithAuthorization");
    expect(step.sign?.post.endpoint).toBe("/execute/permits");
    expect(q.fees.gasUsd).toBe(0);
  });
});
