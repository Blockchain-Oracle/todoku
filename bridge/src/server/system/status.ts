import "server-only";

import { formatUnits } from "viem";

import { DRIP } from "@/config/drip";
import { GAS, VM_COVER_NEED } from "@/config/gas";
import { QIE_RPC_URLS } from "@/config/qie";
import { chainById } from "@/engine/chains";
import { NON_EVM_NATIVE, SOLANA_CHAIN_ID, TRON_CHAIN_ID } from "@/engine/vm";
import { publicClient } from "@/server/chain/clients";
import { dripAccount } from "@/server/chain/signer";
import { db } from "@/server/db/client";
import { gasNeed } from "@/server/drip/policy";
import { laneState } from "@/server/lanes";
import { heartbeatAgeSeconds, WORKER_PROCESS } from "@/server/system/heartbeat";
import { servicesHealth } from "@/server/system/services";
import { vmBalances } from "@/server/vm/balances";
import { solanaDripAddress, tronDripAddress } from "@/server/vm/send";

/**
 * Everything the bridge depends on, read live (revamp A5): QIE's lanes, Relay and QIEDEX, each QIE RPC, the
 * fee-cover wallet on every chain (as covers left), and the worker. One read feeds /status and the ops alerts.
 */

export interface CoverWallet {
  chainId: number;
  symbol: string;
  /** Formatted balance, or null when the chain didn't answer. */
  balance: string | null;
  /** About how many covers it can still send (null when unknown). */
  coversLeft: number | null;
}

export interface SystemStatus {
  lanes: Awaited<ReturnType<typeof laneState>>;
  services: Awaited<ReturnType<typeof servicesHealth>>;
  rpcs: { url: string; ok: boolean; ms: number | null }[];
  covers: CoverWallet[];
  workerAgeSeconds: number | null;
  checkedAt: number;
}

const COVER_CHAINS = [56, 1, 1990, 8453, 42161, 10, 137, 43114] as const;
const CACHE_MS = 30_000;
let cached: { at: number; value: SystemStatus } | null = null;

async function rpc(url: string): Promise<{ url: string; ok: boolean; ms: number | null }> {
  const started = Date.now();
  try {
    const response = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_blockNumber", params: [] }), signal: AbortSignal.timeout(4_000), cache: "no-store" });
    const body = (await response.json()) as { result?: string };
    return { url, ok: response.ok && Boolean(body.result), ms: Date.now() - started };
  } catch {
    return { url, ok: false, ms: null };
  }
}

async function evmCover(chainId: number): Promise<CoverWallet> {
  const chain = chainById(chainId);
  try {
    const [balance, { wei }] = await Promise.all([publicClient(chainId).getBalance({ address: dripAccount().address }), gasNeed(chainId, GAS.relaySource)]);
    return { chainId, symbol: chain.native.symbol, balance: formatUnits(balance, 18), coversLeft: wei > 0n ? Number(balance / wei) : null };
  } catch {
    return { chainId, symbol: chain.native.symbol, balance: null, coversLeft: null };
  }
}

async function vmCover(chainId: number): Promise<CoverWallet> {
  const chain = chainById(chainId);
  const vm = chainId === SOLANA_CHAIN_ID ? "svm" : "tvm";
  try {
    const address = vm === "svm" ? await solanaDripAddress() : tronDripAddress();
    const raw = BigInt((await vmBalances(vm, address))[NON_EVM_NATIVE[chainId]] ?? "0");
    const need = VM_COVER_NEED[chainId];
    return { chainId, symbol: chain.native.symbol, balance: formatUnits(raw, chain.native.decimals), coversLeft: need ? Number(raw / need) : null };
  } catch {
    return { chainId, symbol: chain.native.symbol, balance: null, coversLeft: null };
  }
}

export async function systemStatus(): Promise<SystemStatus> {
  if (cached && Date.now() - cached.at < CACHE_MS) return cached.value;
  const [lanes, services, rpcs, covers, workerAgeSeconds] = await Promise.all([
    laneState(),
    servicesHealth(),
    Promise.all(QIE_RPC_URLS.map(rpc)),
    Promise.all([...COVER_CHAINS.map(evmCover), vmCover(SOLANA_CHAIN_ID), vmCover(TRON_CHAIN_ID)]),
    heartbeatAgeSeconds(db(), WORKER_PROCESS).catch(() => null),
  ]);
  const value = { lanes, services, rpcs, covers, workerAgeSeconds, checkedAt: Date.now() };
  cached = { at: Date.now(), value };
  return value;
}

/** A fee-cover wallet is low when it can send fewer covers than the floor. */
export const coverLow = (c: CoverWallet) => c.coversLeft !== null && c.coversLeft < DRIP.floorCovers;
