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

import solFixture from "../__fixtures__/relay-solana-sol.json";
import tonFixture from "../__fixtures__/relay-ton.json";
import tronFixture from "../__fixtures__/relay-tron-usdt.json";

describe("Relay from Solana, Tron and TON (real responses 2026-11-29)", () => {
  it("Solana: one deposit with instructions and lookup tables, on the origin chain", () => {
    const [step] = parseRelayQuote(solFixture, "bsc", 792703809).steps;
    expect(step.chainId).toBe(792703809);
    expect(step.svm?.instructions.length).toBeGreaterThan(0);
    expect(step.tx).toBeUndefined();
  });
  it("Tron: an approve and a deposit as contract calls", () => {
    const steps = parseRelayQuote(tronFixture, "bsc", 728126428).steps;
    expect(steps.map((s) => s.id)).toEqual(["approve", "deposit"]);
    expect(steps.every((s) => s.tvm?.type === "TriggerSmartContract")).toBe(true);
  });
  it("TON: one deposit as TON Connect messages", () => {
    const [step] = parseRelayQuote(tonFixture, "bsc", 224235520).steps;
    expect(step.ton?.messages[0].value).toBe("5000000000");
  });
});

import depositFixture from "../__fixtures__/relay-deposit-address.json";

describe("Relay deposit address (useDepositAddress, real response 2026-11-29)", () => {
  it("reads the address to pay from any wallet or exchange, and the request to follow", () => {
    const q = parseRelayQuote(depositFixture, "bsc");
    expect(q.depositAddress).toMatch(/^0x[0-9a-f]{40}$/i);
    expect(q.requestId).toMatch(/^0x/);
  });
});
