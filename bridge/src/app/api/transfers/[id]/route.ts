import { connection } from "next/server";
import { isHash } from "viem";
import { z } from "zod";

import type { LaneId } from "@/engine/routers/types";
import { verifyBurn, verifyFinish, verifyUserTx } from "@/server/transfers/chain-reads";
import { getTransfer, patchTransfer, publicTransfer } from "@/server/transfers/store";
import { relayStatus } from "@/server/transfers/relay-status";
import { advanceOne } from "@/server/transfers/watcher";
import { clientIp, rateLimit } from "@/server/rate-limit";
import { ATOMIC_LEGS } from "@/server/transfers/legs";

/** GET /api/transfers/<id> → the transfer, advanced from the chain first (no wallet needed: /t/<id>). */
export async function GET(_request: Request, ctx: RouteContext<"/api/transfers/[id]">): Promise<Response> {
  await connection();
  const { id } = await ctx.params;
  await advanceOne(id);
  const row = await getTransfer(id);
  if (!row) return Response.json({ error: "No such transfer" }, { status: 404 });
  return Response.json(publicTransfer(row), { headers: { "cache-control": "no-store" } });
}

const patchBody = z.union([
  /** Called off by its sender before anything was sent (the wallet that made it). */
  z.object({ cancel: z.literal(true), user: z.string().max(64) }),
  z.object({ burnTx: z.string().refine((v) => isHash(v)) }),
  z.object({ finishTx: z.string().refine((v) => isHash(v)) }),
  /**
   * A plan's leg: `sent` with the user's tx (checked: theirs, confirmed) and what it should bring, or `landed` with
   * what arrived (measured on chain as the target's balance minus `before`).
   */
  z.object({
    leg: z.string().max(40),
    tx: z.string().refine((v) => isHash(v)).nullable(),
    arrived: z.string().regex(/^\d{1,40}$/).optional(),
    final: z.boolean().optional(),
    before: z.string().regex(/^\d{1,40}$/).optional(),
    expect: z.string().regex(/^\d{1,40}$/).optional(),
    requestId: z.string().max(100).nullable().optional(),
    target: z.object({ chainId: z.number().int(), token: z.string().max(64), decimals: z.number().int().min(0).max(36) }).optional(),
  }),
]);

/**
 * PATCH /api/transfers/<id> { burnTx } → recorded only once the chain shows this user's burn on the lane.
 * PATCH { finishTx } → the wrap or send on QIE after the release, recorded once confirmed on QIE.
 * PATCH { cancel, user } → called off: only while nothing was sent (no transaction on any step, no deposit at Relay).
 */
export async function PATCH(request: Request, ctx: RouteContext<"/api/transfers/[id]">): Promise<Response> {
  await connection();
  if (!rateLimit(`transfers:${clientIp(request)}`, 20, 60_000).ok) return Response.json({ error: "Slow down a little" }, { status: 429 });
  const { id } = await ctx.params;
  const row = await getTransfer(id);
  if (!row) return Response.json({ error: "No such transfer" }, { status: 404 });
  const parsed = patchBody.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Bad step" }, { status: 400 });
  if ("cancel" in parsed.data) {
    if (parsed.data.user.toLowerCase() !== row.userAddress.toLowerCase()) return Response.json({ error: "Only the wallet that started it can cancel it" }, { status: 403 });
    if (row.state === "cancelled") return Response.json(publicTransfer(row));
    const sent = Boolean(row.sourceTx || row.fillTx || row.burnTx || row.releaseTx || row.finishTx) || (row.legs ?? []).some((l) => l.tx);
    // A Solana, Tron or TON deposit is recorded only once Relay sees it: ask Relay before calling it off.
    const relay = row.requestId ? await relayStatus(row.requestId) : null;
    if (row.state !== "started" || sent || (relay && relay.state !== "waiting" && relay.state !== "unknown"))
      return Response.json({ error: "Something was already sent, so it keeps going. Follow it in Activity." }, { status: 409 });
    await patchTransfer(id, { state: "cancelled" });
    const next = await getTransfer(id);
    return Response.json(next ? publicTransfer(next) : null);
  }
  if ("leg" in parsed.data) {
    if (row.kind !== "plan" || !row.legs) return Response.json({ error: "Not a plan transfer" }, { status: 409 });
    const { leg, tx, arrived, final, before, expect, requestId, target: landsIn } = parsed.data;
    const target = row.legs.find((l) => l.id === leg);
    if (!target) return Response.json({ error: "No such leg" }, { status: 404 });
    if (tx && tx !== target.tx && !(await verifyUserTx(target.chainId, tx as `0x${string}`, row.userAddress as `0x${string}`))) {
      return Response.json({ error: "That transaction isn't yours or isn't confirmed yet" }, { status: 422 });
    }
    // Landed needs an arrival (or a single atomic tx on QIE); otherwise the leg is only sent.
    const landed = Boolean(arrived) || (ATOMIC_LEGS.has(target.kind) && Boolean(tx ?? target.tx));
    const legs = row.legs.map((l) =>
      l.id === leg
        ? {
            ...l,
            state: landed ? ("landed" as const) : ("sent" as const),
            tx: tx ?? l.tx,
            ...(arrived ? { arrived } : {}),
            ...(before ? { before } : {}),
            ...(expect ? { expect } : {}),
            ...(requestId !== undefined ? { requestId } : {}),
            ...(landsIn ? { target: landsIn } : {}),
          }
        : l,
    );
    // A verified transaction brings a cancelled transfer back: calling it off can never strand a real one.
    const revived = row.state === "cancelled" && tx ? { state: "started" } : {};
    await patchTransfer(id, { legs, ...revived, ...(final && landed ? { state: "done", releasedQie: arrived ?? null } : {}) });
    const next = await getTransfer(id);
    return Response.json(next ? publicTransfer(next) : null);
  }
  if ("finishTx" in parsed.data) {
    const ok = await verifyFinish(parsed.data.finishTx as `0x${string}`, row.userAddress as `0x${string}`, row.recipient);
    if (!ok) return Response.json({ error: "That transaction isn't confirmed on QIE yet" }, { status: 422 });
    await patchTransfer(id, { finishTx: parsed.data.finishTx });
    const next = await getTransfer(id);
    return Response.json(next ? publicTransfer(next) : null);
  }
  const burn = await verifyBurn(row.lane as LaneId, parsed.data.burnTx as `0x${string}`, row.userAddress as `0x${string}`);
  if (!burn) return Response.json({ error: "That burn isn't confirmed on chain yet" }, { status: 422 });
  await patchTransfer(id, { state: "burned", burnTx: parsed.data.burnTx, burnAmount: burn.amount.toString(), burnedAt: new Date() });
  const next = await getTransfer(id);
  return Response.json(next ? publicTransfer(next) : null);
}
