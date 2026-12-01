import "server-only";

import { type Address, erc20Abi, type Hash, zeroAddress } from "viem";

import { BSC_LANE } from "@/engine/lanes";
import { vmOf } from "@/engine/vm";
import { publicClient } from "@/server/chain/clients";
import type { PlanLegRecord } from "@/server/db/schema";
import type { LaneId } from "@/engine/routers/types";

import { findRelease, wqieDelivered } from "./chain-reads";
import { nudgeBscClaim } from "./nudge";
import { debridgeStatus, lifiStatus } from "@/server/quote/more-routers";

import { relayStatus } from "./relay-status";
import { legState } from "./legs";
import { getTransfer, openTransfers, patchTransfer, type TransferRow } from "./store";

/**
 * Advances every open transfer from the chain and Relay, with no browser needed (so /t/<id> is right with every tab
 * closed): started → filled (Relay filled; WQIE that arrived read from the fill receipt) → burned (set by the API once
 * the user's burn is verified) → done (QIE's release found on QIE). Stalls are named, never hidden.
 */

const PARTIAL_AFTER_MS = 30 * 60_000;
/** Three times the lane's p90 before calling it stalled (BNB Chain p90 54 s; Ethereum max seen 5,021 s). */
const STALL_AFTER_MS = { bsc: 3 * BSC_LANE.p90Seconds * 1000, eth: 2 * 60 * 60_000 } as const;

/** The token a leg lands, at the user's address, read on its chain (EVM only). */
async function balanceAt(target: NonNullable<PlanLegRecord["target"]>, user: Address): Promise<bigint> {
  const client = publicClient(target.chainId);
  if (target.token.toLowerCase() === zeroAddress) return client.getBalance({ address: user });
  return client.readContract({ address: target.token as Address, abi: erc20Abi, functionName: "balanceOf", args: [user] });
}

/**
 * A plan with every tab closed: the browser drives the legs the user signs, but once a leg is sent the worker watches
 * it land (Relay's status for Relay legs, refunds included; the target's balance against what it held before), so
 * Activity, /t and the Explorer show the truth and the next Continue spends only what arrived.
 */
async function advancePlan(t: TransferRow): Promise<void> {
  const legs = t.legs ?? [];
  const i = legs.findIndex((l) => legState(l) !== "landed");
  if (i === -1) {
    if (t.state !== "done") await patchTransfer(t.id, { state: "done", releasedQie: legs.at(-1)?.arrived ?? t.releasedQie });
    return;
  }
  const leg = legs[i];
  if (legState(leg) === "pending") {
    // The next signature is the user's: say so once it has waited a while.
    if (i > 0 && t.state === "started" && Date.now() - t.updatedAt.getTime() > PARTIAL_AFTER_MS) await patchTransfer(t.id, { state: "partial" });
    return;
  }
  const requestId = leg.requestId ?? (i === 0 ? t.requestId : null);
  if (leg.kind === "relay" && requestId) {
    const s = await relayStatus(requestId);
    if (s.state === "refunded") {
      await patchTransfer(t.id, { state: "refunded", refundTx: s.refundTx ?? null, error: "Relay sent it back on the chain it left from" });
      return;
    }
    if (s.state !== "filled") return;
  }
  if (!leg.target || leg.before === undefined) return; // nothing to measure against: the browser reports the arrival
  const last = i === legs.length - 1;
  if (vmOf(leg.target.chainId) !== "evm") {
    // Out to Solana, Tron or TON: no balance read from here. Relay's own "filled" (checked above) is the arrival, at
    // what Relay quoted for it; a leg that isn't Relay's is left for the browser to report.
    if (leg.kind !== "relay" || !requestId) return;
    const next = legs.map((l, n) => (n === i ? { ...l, state: "landed" as const, arrived: l.expect ?? l.arrived } : l));
    await patchTransfer(t.id, { legs: next, ...(last ? { state: "done", releasedQie: leg.expect ?? null } : t.state === "started" ? {} : { state: "started" }) });
    return;
  }
  const user = (t.recipient && last ? t.recipient : t.userAddress) as Address;
  const now = await balanceAt(leg.target, user);
  const before = BigInt(leg.before);
  const floor = before + (leg.expect ? (BigInt(leg.expect) * 97n) / 100n : 1n);
  if (now < floor || now <= before) return;
  const arrived = (now - before).toString();
  const next = legs.map((l, n) => (n === i ? { ...l, state: "landed" as const, arrived } : l));
  await patchTransfer(t.id, { legs: next, ...(last ? { state: "done", releasedQie: arrived } : t.state === "started" ? {} : { state: "started" }) });
}

async function advance(t: TransferRow): Promise<void> {
  if (t.kind === "plan") return advancePlan(t);
  const lane = t.lane as LaneId;
  const user = t.userAddress as Address;
  if (t.state === "started" && (t.router === "relay" ? t.requestId : t.sourceTx)) {
    // Each router's own status (Relay by request; deBridge and LI.FI by the source transaction), then the WQIE that
    // the fill delivered to the person's own address, read from its receipt.
    const s =
      t.router === "debridge" ? await debridgeStatus(t.sourceTx as string) : t.router === "lifi" ? await lifiStatus(t.sourceTx as string) : await relayStatus(t.requestId as string);
    if (s.state === "filled" && s.fillTx) {
      const delivered = await wqieDelivered(lane, s.fillTx as Hash, user);
      if (delivered) await patchTransfer(t.id, { state: "filled", fillTx: s.fillTx, wqieArrived: delivered.amount.toString() });
    } else if (s.state === "refunded") {
      await patchTransfer(t.id, { state: "refunded", refundTx: s.refundTx ?? null });
    }
    return;
  }
  if ((t.state === "filled" || t.state === "partial") && !t.burnTx) {
    if (t.state === "filled" && Date.now() - t.updatedAt.getTime() > PARTIAL_AFTER_MS) await patchTransfer(t.id, { state: "partial" });
    return;
  }
  if ((t.state === "burned" || t.state === "stalled") && t.burnTx && t.burnAmount && t.burnedAt) {
    const release = await findRelease(lane, user, t.burnTx as Hash, BigInt(t.burnAmount), t.burnedAt);
    if (release) {
      await patchTransfer(t.id, { state: "done", releaseTx: release.tx, releasedQie: release.amount.toString() });
      return;
    }
    const waited = Date.now() - t.burnedAt.getTime();
    if (lane === "bsc" && !t.nudgedAt && waited > BSC_LANE.p90Seconds * 1000) {
      await nudgeBscClaim(t.burnTx, t.userAddress);
      await patchTransfer(t.id, { nudgedAt: new Date() });
    }
    if (t.state === "burned" && waited > STALL_AFTER_MS[lane]) await patchTransfer(t.id, { state: "stalled" });
  }
}

export async function watchOnce(): Promise<number> {
  const open = await openTransfers();
  await Promise.all(
    open.map((t) =>
      advance(t).catch((error) => {
        console.warn(`[watcher] ${t.id}`, error instanceof Error ? error.message : error);
      }),
    ),
  );
  return open.length;
}

/** Advance one transfer now (a viewer's poll), at most once per few seconds per transfer. */
const lastRun = new Map<string, number>();
export async function advanceOne(id: string): Promise<void> {
  const now = Date.now();
  if (now - (lastRun.get(id) ?? 0) < 3_000) return;
  lastRun.set(id, now);
  const t = await getTransfer(id);
  // A cancelled transfer sent nothing: there is nothing to follow (a verified transaction reopens it first).
  if (t && t.state !== "cancelled") await advance(t).catch((error) => console.warn(`[watcher] ${id}`, error instanceof Error ? error.message : error));
}
