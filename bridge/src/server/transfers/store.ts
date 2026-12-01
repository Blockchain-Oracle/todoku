import "server-only";

import { and, desc, eq, inArray, ne, sql } from "drizzle-orm";

import { db } from "@/server/db/client";
import { transfers } from "@/server/db/schema";

export type TransferRow = typeof transfers.$inferSelect;
/** "cancelled": the sender called it off before anything was sent (never listed; its own page still shows it). */
export type TransferState = "started" | "filled" | "burned" | "done" | "refunded" | "failed" | "partial" | "stalled" | "cancelled";

/** States the watcher still advances. */
export const OPEN_STATES: TransferState[] = ["started", "filled", "burned", "partial", "stalled"];

export async function getTransfer(id: string): Promise<TransferRow | null> {
  const [row] = await db().select().from(transfers).where(eq(transfers.id, id)).limit(1);
  return row ?? null;
}

export async function listForAddress(address: string, limit = 50): Promise<TransferRow[]> {
  return db()
    .select()
    .from(transfers)
    .where(and(eq(transfers.userAddress, address.toLowerCase()), ne(transfers.state, "cancelled")))
    .orderBy(desc(transfers.createdAt))
    .limit(limit);
}

export async function listRecent(limit = 50): Promise<TransferRow[]> {
  return db().select().from(transfers).where(ne(transfers.state, "cancelled")).orderBy(desc(transfers.createdAt)).limit(limit);
}

export async function openTransfers(): Promise<TransferRow[]> {
  return db()
    .select()
    .from(transfers)
    .where(and(inArray(transfers.state, OPEN_STATES), sql`${transfers.createdAt} > now() - interval '7 days'`))
    .limit(200);
}

export async function insertTransfer(row: typeof transfers.$inferInsert): Promise<void> {
  await db().insert(transfers).values(row).onConflictDoNothing();
}

export async function patchTransfer(id: string, patch: Partial<typeof transfers.$inferInsert>): Promise<void> {
  await db().update(transfers).set({ ...patch, updatedAt: new Date() }).where(eq(transfers.id, id));
}

/** The public shape (the same on every surface; addresses are public on-chain anyway). */
export function publicTransfer(r: TransferRow) {
  return {
    id: r.id,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
    state: r.state as TransferState,
    user: r.userAddress,
    from: { chainId: r.fromChainId, token: r.fromToken, symbol: r.fromSymbol, decimals: r.fromDecimals, amount: r.fromAmount, usd: r.fromUsd },
    lane: r.lane,
    router: r.router,
    requestId: r.requestId,
    quotedQie: r.quotedQie,
    minQie: r.minQie,
    tx: { source: r.sourceTx, fill: r.fillTx, burn: r.burnTx, release: r.releaseTx, refund: r.refundTx, finish: r.finishTx },
    deliver: r.deliver as "qie" | "wqie",
    recipient: r.recipient,
    kind: r.kind as "lane" | "plan",
    to: r.toChainId === null ? null : { chainId: r.toChainId, token: r.toToken ?? "", symbol: r.toSymbol ?? "", decimals: r.toDecimals ?? 18 },
    legs: r.legs ?? null,
    wqieArrived: r.wqieArrived,
    burnAmount: r.burnAmount,
    releasedQie: r.releasedQie,
    nudged: Boolean(r.nudgedAt),
    burnedAt: r.burnedAt?.toISOString() ?? null,
    error: r.error,
  };
}
export type PublicTransfer = ReturnType<typeof publicTransfer>;
