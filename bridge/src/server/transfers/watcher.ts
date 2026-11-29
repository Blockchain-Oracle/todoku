import "server-only";

import type { Address, Hash } from "viem";

import { BSC_LANE } from "@/engine/lanes";
import type { LaneId } from "@/engine/routers/types";

import { findRelease, wqieDelivered } from "./chain-reads";
import { nudgeBscClaim } from "./nudge";
import { relayStatus } from "./relay-status";
import { getTransfer, openTransfers, patchTransfer, type TransferRow } from "./store";

/**
 * Advances every open transfer from the chain and Relay, with no browser needed (so /t/<id> is right with every tab
 * closed): started → filled (Relay filled; WQIE that arrived read from the fill receipt) → burned (set by the API once
 * the user's burn is verified) → done (QIE's release found on QIE). Stalls are named, never hidden.
 */

const PARTIAL_AFTER_MS = 30 * 60_000;
/** Three times the lane's p90 before calling it stalled (BNB Chain p90 54 s; Ethereum max seen 5,021 s). */
const STALL_AFTER_MS = { bsc: 3 * BSC_LANE.p90Seconds * 1000, eth: 2 * 60 * 60_000 } as const;

async function advance(t: TransferRow): Promise<void> {
  // A plan's legs are driven and reported by the browser, each tx checked on chain by the API.
  if (t.kind === "plan") return;
  const lane = t.lane as LaneId;
  const user = t.userAddress as Address;
  if (t.state === "started" && t.requestId) {
    const s = await relayStatus(t.requestId);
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
  if (t) await advance(t).catch((error) => console.warn(`[watcher] ${id}`, error instanceof Error ? error.message : error));
}
