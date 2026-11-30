import { describe, expect, it } from "vitest";

import type { Condition } from "@/engine/graph";
import { QIE_SIDE } from "@/engine/pairs";
import type { Route } from "@/engine/route";
import type { Token } from "@/engine/tokens";

import { type LadderInput, ladder } from "../ladder";

const USDC: Token = { chainId: 8453, address: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913", symbol: "USDC", name: "USD Coin", decimals: 6 };
const route = (conditions: Condition[] = []) => ({ conditions, gas: [] }) as unknown as Route;

const base: LadderInput = {
  wallet: "connected",
  walletOk: true,
  from: USDC,
  to: QIE_SIDE[0],
  raw: 5_000_000n,
  balance: { state: "known", raw: 10_000_000n, text: "10" },
  chainName: "Base",
  recipient: { status: "none" },
  route: route(),
  stale: false,
  fetching: false,
  error: null,
  minimum: null,
  unavailableRows: 0,
  notice: null,
};

describe("the card's button ladder (one missing thing at a time, from the graph)", () => {
  it("reaches Review, the only primary button besides Connect", () => {
    expect(ladder(base)).toMatchObject({ label: "Review", tone: "primary", act: { kind: "review" } });
    expect(ladder({ ...base, wallet: "none" })).toMatchObject({ label: "Connect wallet", tone: "primary" });
    // From TON (or Solana, Tron): the sending wallet first, then the EVM wallet that receives.
    expect(ladder({ ...base, wallet: "none", source: { vm: "ton", connected: false } })).toMatchObject({ label: "Connect a TON wallet to send", act: { kind: "connect", vm: "ton" } });
    expect(ladder({ ...base, wallet: "none", source: { vm: "ton", connected: true } })).toMatchObject({ label: "Connect an EVM wallet to receive", act: { kind: "connect" } });
  });
  it("never says 'Not enough' while the balance is unknown", () => {
    expect(ladder({ ...base, balance: { state: "loading", raw: 0n, text: "" } }).label).toBe("Reading your balance…");
    expect(ladder({ ...base, balance: { state: "unread", raw: 0n, text: "" } }).label).toBe("Can't read your USDC right now");
    expect(ladder({ ...base, balance: { state: "known", raw: 1n, text: "0.000001" } }).label).toBe("Not enough USDC");
  });
  it("a refusal with a fix makes the button that fix, with the reason in the note", () => {
    const fix = { kind: "amount" as const, label: "Use 490 USDC", amount: "490" };
    const rung = ladder({ ...base, route: route([{ id: "too-large", copy: "Too large for today's pools (max about $500)", blocks: true, fix }]) });
    expect(rung).toMatchObject({ label: "Use 490 USDC", tone: "fix", act: fix, note: { tone: "error" } });
  });
  it("a refusal without a fix names it and stays disabled", () => {
    const rung = ladder({ ...base, route: route([{ id: "lane-paused", copy: "QIE's bridge on BNB Chain is paused", blocks: true }]) });
    expect(rung).toMatchObject({ label: "QIE's bridge is paused", disabled: true, note: { text: "QIE's bridge on BNB Chain is paused" } });
  });
  it("a background refresh keeps Review; a different input waits for its price", () => {
    expect(ladder({ ...base, fetching: true }).label).toBe("Review");
    expect(ladder({ ...base, stale: true }).label).toBe("Updating price…");
  });
  it("doesn't repeat a dashed row's reason in the note (B15)", () => {
    expect(ladder({ ...base, route: undefined, unavailableRows: 1, notice: "Relay: no route" }).note).toBeUndefined();
  });
  it("offers the minimum as the fix when the amount is too small", () => {
    const rung = ladder({ ...base, route: undefined, minimum: { amount: "0.42", usd: "$0.42" } });
    expect(rung).toMatchObject({ label: "Use 0.42 USDC", act: { kind: "amount", amount: "0.42" } });
  });
  it("a recipient that doesn't check out opens settings", () => {
    expect(ladder({ ...base, recipient: { status: "bad", reason: "That's the zero address" } })).toMatchObject({ act: { kind: "settings" }, tone: "fix", note: { tone: "error" } });
  });
});
