import "server-only";

import { and, count, eq, gte, ne } from "drizzle-orm";
import { formatEther, formatUnits } from "viem";

import { COPY } from "@/config/copy";
import { DRIP } from "@/config/drip";
import { serverEnv } from "@/config/env";
import { chainById } from "@/engine/chains";
import { LANE_INFO } from "@/engine/route";
import type { LaneId } from "@/engine/routers/types";
import { publicClient } from "@/server/chain/clients";
import { db } from "@/server/db/client";
import { drips } from "@/server/db/schema";
import { prices } from "@/server/prices";
import type { TransferRow } from "@/server/transfers/store";

export type DripVerdict = { ok: true; chainId: number; amountWei: bigint; reason: string } | { ok: false; copy: string; status: number };

const DAY_MS = 24 * 60 * 60_000;

/**
 * May the fee-cover wallet pay this user's burn gas? Only for a reason the chain proves: Relay filled this transfer
 * and the fill receipt delivered at least $2 of WQIE to the user's own address on the lane chain (critique #7).
 */
export async function evaluateBurnDrip(t: TransferRow, ip: string): Promise<DripVerdict> {
  const lane = t.lane as LaneId;
  const chainId = LANE_INFO[lane].chainId;
  const disabled = (serverEnv().DRIP_DISABLED_CHAINS ?? "").split(",").map((x) => Number(x.trim()));
  if (disabled.includes(chainId)) return { ok: false, copy: COPY.dripEmpty, status: 409 };
  if (t.state !== "filled" || !t.wqieArrived) return { ok: false, copy: "Fee cover starts once your WQIE has arrived", status: 409 };

  const chain = chainById(chainId);
  const [qiePrice, nativePrice] = await Promise.all([
    prices(["coingecko:qie"]).then((p) => p["coingecko:qie"] ?? null),
    prices([chain.nativePriceKey]).then((p) => p[chain.nativePriceKey] ?? null),
  ]);
  const arrivedUsd = qiePrice === null ? null : Number(formatUnits(BigInt(t.wqieArrived), 18)) * qiePrice;
  if (arrivedUsd === null || arrivedUsd < DRIP.minReasonUsd) return { ok: false, copy: `Fee cover is for transfers of $${DRIP.minReasonUsd} or more`, status: 409 };

  const client = publicClient(chainId);
  const [gasPrice, balance] = await Promise.all([client.getGasPrice(), client.getBalance({ address: t.userAddress as `0x${string}` })]);
  const need = gasPrice * LANE_INFO[lane].burnGas;
  if (balance >= (need * 6n) / 5n) return { ok: false, copy: "You already hold enough for this network fee", status: 409 };
  const amountWei = (need * BigInt(Math.round(DRIP.margin * 100))) / 100n - balance;
  if (nativePrice !== null && Number(formatEther(amountWei)) * nativePrice > (DRIP.maxUsd[chainId] ?? 0)) return { ok: false, copy: COPY.dripEmpty, status: 409 };

  const since = new Date(Date.now() - DAY_MS);
  const live = ne(drips.status, "refused");
  const [[mine], [chainCount], [ipCount]] = await Promise.all([
    db().select({ n: count() }).from(drips).where(and(eq(drips.toAddress, t.userAddress), eq(drips.chainId, chainId), gte(drips.createdAt, since), live)),
    db().select({ n: count() }).from(drips).where(and(eq(drips.chainId, chainId), gte(drips.createdAt, since), live)),
    db().select({ n: count() }).from(drips).where(and(eq(drips.ip, ip), gte(drips.createdAt, since), live)),
  ]);
  if (mine.n > 0) return { ok: false, copy: COPY.dripUsed(chain.name), status: 429 };
  if (chainCount.n >= DRIP.dailyCapPerChain || ipCount.n >= DRIP.perIpPerDay) return { ok: false, copy: COPY.dripEmpty, status: 429 };
  return { ok: true, chainId, amountWei, reason: `fill ${t.fillTx} delivered ${formatUnits(BigInt(t.wqieArrived), 18)} WQIE` };
}

/** Gas for a Relay leg's approve + deposit on the far chain (BNB Chain or Ethereum). */
const RELAY_LEG_GAS = 180_000n;

/**
 * May the fee-cover wallet pay the gas for a plan's Relay leg (QIE → WQIE on BNB Chain → anything)? Only once the
 * user's bridge leg is confirmed on chain (the API checked its tx) and the Relay leg is the next one, worth $2+.
 */
export async function evaluatePlanDrip(t: TransferRow, ip: string): Promise<DripVerdict> {
  const legs = t.legs ?? [];
  const next = legs.find((l) => l.state === "pending");
  const bridgeDone = legs.some((l) => l.kind === "bridge" && l.state === "done" && l.tx);
  if (!next || next.kind !== "relay" || !bridgeDone) return { ok: false, copy: "Fee cover starts once your bridge step has landed", status: 409 };
  const chainId = next.chainId;
  const disabled = (serverEnv().DRIP_DISABLED_CHAINS ?? "").split(",").map((x) => Number(x.trim()));
  if (disabled.includes(chainId) || DRIP.maxUsd[chainId] === undefined) return { ok: false, copy: COPY.dripEmpty, status: 409 };
  const valueUsd = t.fromUsd === null ? null : Number(t.fromUsd);
  if (valueUsd === null || valueUsd < DRIP.minReasonUsd) return { ok: false, copy: `Fee cover is for transfers of $${DRIP.minReasonUsd} or more`, status: 409 };
  const chain = chainById(chainId);
  const nativePrice = await prices([chain.nativePriceKey]).then((p) => p[chain.nativePriceKey] ?? null);
  const client = publicClient(chainId);
  const [gasPrice, balance] = await Promise.all([client.getGasPrice(), client.getBalance({ address: t.userAddress as `0x${string}` })]);
  const need = gasPrice * RELAY_LEG_GAS;
  if (balance >= (need * 6n) / 5n) return { ok: false, copy: "You already hold enough for this network fee", status: 409 };
  const amountWei = (need * BigInt(Math.round(DRIP.margin * 100))) / 100n - balance;
  if (nativePrice !== null && Number(formatEther(amountWei)) * nativePrice > (DRIP.maxUsd[chainId] ?? 0)) return { ok: false, copy: COPY.dripEmpty, status: 409 };
  const since = new Date(Date.now() - DAY_MS);
  const live = ne(drips.status, "refused");
  const [[mine], [chainCount], [ipCount]] = await Promise.all([
    db().select({ n: count() }).from(drips).where(and(eq(drips.toAddress, t.userAddress), eq(drips.chainId, chainId), gte(drips.createdAt, since), live)),
    db().select({ n: count() }).from(drips).where(and(eq(drips.chainId, chainId), gte(drips.createdAt, since), live)),
    db().select({ n: count() }).from(drips).where(and(eq(drips.ip, ip), gte(drips.createdAt, since), live)),
  ]);
  if (mine.n > 0) return { ok: false, copy: COPY.dripUsed(chain.name), status: 429 };
  if (chainCount.n >= DRIP.dailyCapPerChain || ipCount.n >= DRIP.perIpPerDay) return { ok: false, copy: COPY.dripEmpty, status: 429 };
  return { ok: true, chainId, amountWei, reason: `plan ${t.id}: bridge leg landed, Relay leg next on ${chain.name}` };
}
