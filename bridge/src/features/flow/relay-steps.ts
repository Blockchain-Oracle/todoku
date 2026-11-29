"use client";

import type { Address, Hash, TypedDataDomain } from "viem";
import { signTypedData } from "wagmi/actions";

import type { RouterSign, RouterStep } from "@/engine/routers/types";
import { wagmiConfig } from "@/features/wallets/config";

import { api } from "./api";

/**
 * Relay's signature steps (gasless USDC, `usePermit`): the person signs an EIP-712 message in their wallet, Todoku's
 * server hands it to Relay (the key stays there), and Relay moves the USDC and pays the gas. Shared by the lane runner
 * and the plan runner so both treat a permit the same way.
 */

const POLL_MS = 3_000;
/** How long to wait for Relay to pick up a signed permit before saying so (it usually takes seconds). */
const PERMIT_SEEN_MS = 5 * 60_000;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Relay sends numbers as strings; viem's encoder wants bigints for (u)int fields and a number for the chain id. */
function typedMessage(sign: RouterSign) {
  // viem builds the domain type itself; Relay may list it too.
  const types = Object.fromEntries(Object.entries(sign.types).filter(([name]) => name !== "EIP712Domain"));
  const fields = types[sign.primaryType] ?? [];
  const message: Record<string, unknown> = { ...sign.value };
  for (const f of fields) {
    const v = message[f.name];
    if (/^u?int\d*$/.test(f.type) && (typeof v === "string" || typeof v === "number")) message[f.name] = BigInt(v);
  }
  const domain = { ...sign.domain, chainId: sign.domain.chainId === undefined ? undefined : Number(sign.domain.chainId) } as TypedDataDomain;
  return { domain, types, primaryType: sign.primaryType, message };
}

/** Sign a permit and hand it to Relay. Returns any transaction steps Relay wants sent next (same-chain permits). */
export async function signAndPost(step: RouterStep, account: Address): Promise<RouterStep[]> {
  if (!step.sign) throw new Error("This step has nothing to sign");
  const { domain, types, primaryType, message } = typedMessage(step.sign);
  const signature = await signTypedData(wagmiConfig, { account, domain, types, primaryType, message });
  const answer = await api.permit({ endpoint: step.sign.post.endpoint, body: step.sign.post.body, signature });
  return answer.steps;
}

/** Relay's own view of a request (keyless, CORS-open): the deposit it saw, and whether it filled or refunded. */
export async function relaySeen(requestId: string): Promise<{ inTx?: string; filled: boolean; refunded: boolean }> {
  const response = await fetch(`https://api.relay.link/intents/status/v3?requestId=${requestId}`, { cache: "no-store" }).catch(() => null);
  if (!response?.ok) return { filled: false, refunded: false };
  const s = (await response.json()) as { status?: string; inTxHashes?: string[]; txHashes?: string[] };
  return { inTx: s.inTxHashes?.[0], filled: s.status === "success" && Boolean(s.txHashes?.[0]), refunded: s.status === "refund" };
}

/** After a permit: the deposit Relay made from the person's USDC (its hash is the transfer's source transaction). */
export async function permitDeposit(requestId: string): Promise<Hash> {
  const until = Date.now() + PERMIT_SEEN_MS;
  while (Date.now() < until) {
    const seen = await relaySeen(requestId);
    if (seen.inTx) return seen.inTx as Hash;
    if (seen.refunded) throw new Error("Relay couldn't use the signed permit and nothing was taken. Start again for a fresh price.");
    await sleep(POLL_MS);
  }
  throw new Error("Relay hasn't picked up your signature yet. Nothing has left your wallet; try again.");
}

/** After a Solana, Tron or TON send: the deposit as Relay recorded it (that hash is the transfer's source tx). */
export async function depositSeen(requestId: string, waitMs = PERMIT_SEEN_MS): Promise<string> {
  const until = Date.now() + waitMs;
  while (Date.now() < until) {
    const seen = await relaySeen(requestId);
    if (seen.inTx) return seen.inTx;
    if (seen.refunded) throw new Error("Relay sent it back on the chain it came from.");
    await sleep(POLL_MS);
  }
  throw new Error("Relay hasn't seen your deposit yet. If your wallet sent it, it will show up: try again in a minute.");
}
