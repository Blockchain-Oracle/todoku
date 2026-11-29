"use client";

import { type Address, formatEther } from "viem";

import { COPY } from "@/config/copy";
import { type CoverStep, coverUnits, GAS } from "@/config/gas";
import { chainById } from "@/engine/chains";
import type { GasLine } from "@/engine/graph";
import { NON_EVM_NATIVE, vmOf } from "@/engine/vm";
import { readClient } from "@/features/balances/clients";

import { api } from "./api";

/**
 * Gas right before a signature (Hashi's lesson, read again at signing): if the person's balance on this chain is
 * short, ask Todoku's fee cover and wait for it to land. Never a silent dead end: a refusal throws its own reason.
 */

const POLL_MS = 3_000;
const COVER_WAIT_MS = 120_000;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** What steps need on this chain: today's gas × their units × the margin (the server adds a floor on top). */
export async function gasNeeded(chainId: number, units: bigint): Promise<bigint> {
  const price = await readClient(chainId).getGasPrice();
  return (price * units * BigInt(Math.round(GAS.margin * 100))) / 100n;
}

/** The same, for the steps a cover pays for. */
export const coverNeed = (chainId: number, steps: readonly CoverStep[]) => gasNeeded(chainId, coverUnits(steps));

/** Is this chain's fee paid by Todoku on this route (the quote's answer)? */
export const coveredOn = (gas: readonly GasLine[] | null | undefined, chainId: number) => gas?.some((g) => g.chainId === chainId && g.how === "cover") ?? false;

/**
 * Make sure `user` holds `need` on `chainId`. Returns "held" when they already do, "covered" once Todoku's fee cover
 * has landed. `ask` requests the cover (its refusal message is shown as is).
 */
export async function ensureGas(input: { chainId: number; user: Address; need: bigint; ask: () => Promise<unknown>; onCover?: () => void }): Promise<"held" | "covered"> {
  const client = readClient(input.chainId);
  let balance = await client.getBalance({ address: input.user });
  if (balance >= input.need) return "held";
  input.onCover?.();
  await input.ask().catch((e: Error) => {
    // Already on its way (a retry): keep waiting for it; any other refusal is the answer.
    if (!/already on its way/i.test(e.message)) throw e;
  });
  // The need carries a 1.5× margin and gas prices move between reads: 80% of it still pays the steps.
  const enough = (input.need * 4n) / 5n;
  const until = Date.now() + COVER_WAIT_MS;
  while (balance < enough && Date.now() < until) {
    await sleep(POLL_MS);
    balance = await client.getBalance({ address: input.user });
  }
  if (balance < enough) {
    const chain = chainById(input.chainId);
    throw new Error(COPY.noSourceGas(Number(formatEther(input.need)).toPrecision(2), chain.native.symbol, chain.name));
  }
  return "covered";
}

/**
 * The same, on Solana or Tron (revamp R4): read the sending wallet's coin through the balances API; if it's short, ask
 * Todoku's fee cover (proved by the token being sent) and wait until it lands.
 */
export async function ensureVmGas(input: { chainId: number; owner: string; token: string; need: bigint; onCover?: () => void }): Promise<"held" | "covered"> {
  const vm = vmOf(input.chainId);
  const native = NON_EVM_NATIVE[input.chainId];
  const read = async () => {
    const response = await fetch(`/api/balances/${vm}?address=${encodeURIComponent(input.owner)}`, { cache: "no-store" });
    const body = (await response.json().catch(() => ({}))) as { balances?: Record<string, string> };
    return body.balances ? BigInt(body.balances[native] ?? "0") : null;
  };
  let have = await read();
  if (have !== null && have >= input.need) return "held";
  input.onCover?.();
  await api.cover({ steps: ["source"], chainId: input.chainId, user: input.owner, token: input.token }).catch((e: Error) => {
    if (!/already on its way/i.test(e.message)) throw e;
  });
  const enough = (input.need * 4n) / 5n;
  const until = Date.now() + COVER_WAIT_MS;
  while ((have === null || have < enough) && Date.now() < until) {
    await sleep(POLL_MS);
    have = await read();
  }
  if (have === null || have < enough) {
    const chain = chainById(input.chainId);
    throw new Error(COPY.noSourceGas(input.chainId === 792703809 ? "0.003" : "25", chain.native.symbol, chain.name));
  }
  return "covered";
}
