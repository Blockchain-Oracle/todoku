import "server-only";

import { formatEther } from "viem";
import { z } from "zod";

import { QIE_CHAIN_ID } from "@/config/qie";
import { BSC_CHAIN_ID, BSC_LANE, ETH_LANE, qieBridgeV1Abi } from "@/engine/lanes";

import { publicClient } from "./chain/clients";

/**
 * Live state of QIE's bridge lanes: paused, fee, the native QIE each lane can pay out on QIE, and the
 * Ethereum lane's shared daily allowance. Cached in memory for LANE_TTL_MS (not 'use cache': a 15 s lifetime
 * would become a dynamic hole, context/bridge/08 §7).
 */

const LANE_TTL_MS = 15_000;

const limitsSchema = z.object({
  ethereumToQie: z.object({ available: z.string(), dailyLimit: z.string(), maxPerTxAmount: z.string(), resetsInSeconds: z.number() }),
  qieToEthereum: z.object({ available: z.string(), dailyLimit: z.string(), maxPerTxAmount: z.string(), resetsInSeconds: z.number() }),
});

export interface LaneState {
  readAt: string;
  bsc: { paused: boolean | null; feeBps: number | null; reserveQie: string | null };
  eth: { reserveQie: string | null; inLeftQie: string | null; outLeftQie: string | null; resetsInSeconds: number | null };
}

let cache: { at: number; value: LaneState } | undefined;

async function settle<T>(promise: Promise<T>): Promise<T | null> {
  try {
    return await promise;
  } catch (error) {
    console.warn("[lanes] read failed", error instanceof Error ? error.message : error);
    return null;
  }
}

async function readLimits(): Promise<z.infer<typeof limitsSchema> | null> {
  const response = await fetch(`${ETH_LANE.api}/limits`, { signal: AbortSignal.timeout(5_000), cache: "no-store" });
  if (!response.ok) throw new Error(`limits ${response.status}`);
  return limitsSchema.parse(await response.json());
}

export async function laneState(fresh = false): Promise<LaneState> {
  if (!fresh && cache && Date.now() - cache.at < LANE_TTL_MS) return cache.value;
  const bscClient = publicClient(BSC_CHAIN_ID);
  const qie = publicClient(QIE_CHAIN_ID);
  const [paused, fee, bscReserve, ethReserve, limits] = await Promise.all([
    settle(bscClient.readContract({ address: BSC_LANE.bscBridge, abi: qieBridgeV1Abi, functionName: "paused" })),
    settle(bscClient.readContract({ address: BSC_LANE.bscBridge, abi: qieBridgeV1Abi, functionName: "feeBasisPoints" })),
    settle(qie.getBalance({ address: BSC_LANE.qieBridge })),
    settle(qie.getBalance({ address: ETH_LANE.vault })),
    settle(readLimits()),
  ]);
  const value: LaneState = {
    readAt: new Date().toISOString(),
    bsc: {
      paused,
      feeBps: fee === null ? null : Number(fee),
      reserveQie: bscReserve === null ? null : formatEther(bscReserve),
    },
    eth: {
      reserveQie: ethReserve === null ? null : formatEther(ethReserve),
      inLeftQie: limits ? formatEther(BigInt(limits.ethereumToQie.available)) : null,
      outLeftQie: limits ? formatEther(BigInt(limits.qieToEthereum.available)) : null,
      resetsInSeconds: limits ? limits.ethereumToQie.resetsInSeconds : null,
    },
  };
  cache = { at: Date.now(), value };
  return value;
}

/** The lanes as numbers, for the engine's conditions (src/engine/route.ts LaneSnapshot). */
export function laneSnapshot(state: LaneState): import("@/engine/route").LaneSnapshot {
  const n = (v: string | null) => (v === null ? null : Number(v));
  return {
    bsc: { paused: state.bsc.paused, feeBps: state.bsc.feeBps, reserveQie: n(state.bsc.reserveQie) },
    eth: { reserveQie: n(state.eth.reserveQie), inLeftQie: n(state.eth.inLeftQie), outLeftQie: n(state.eth.outLeftQie), resetsInSeconds: state.eth.resetsInSeconds },
  };
}
