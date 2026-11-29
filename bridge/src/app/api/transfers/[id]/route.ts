import { connection } from "next/server";
import { isHash } from "viem";
import { z } from "zod";

import type { LaneId } from "@/engine/routers/types";
import { verifyBurn, verifyFinish, verifyUserTx } from "@/server/transfers/chain-reads";
import { getTransfer, patchTransfer, publicTransfer } from "@/server/transfers/store";
import { advanceOne } from "@/server/transfers/watcher";
import { clientIp, rateLimit } from "@/server/rate-limit";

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
  z.object({ burnTx: z.string().refine((v) => isHash(v)) }),
  z.object({ finishTx: z.string().refine((v) => isHash(v)) }),
  /** A plan's leg: the user's tx (checked: theirs, confirmed), and what arrived after it (the browser's reading). */
  z.object({ leg: z.string().max(40), tx: z.string().refine((v) => isHash(v)).nullable(), arrived: z.string().regex(/^\d{1,40}$/).optional(), final: z.boolean().optional() }),
]);

/**
 * PATCH /api/transfers/<id> { burnTx } → recorded only once the chain shows this user's burn on the lane.
 * PATCH { finishTx } → the wrap or send on QIE after the release, recorded once confirmed on QIE.
 */
export async function PATCH(request: Request, ctx: RouteContext<"/api/transfers/[id]">): Promise<Response> {
  await connection();
  if (!rateLimit(`transfers:${clientIp(request)}`, 20, 60_000).ok) return Response.json({ error: "Slow down a little" }, { status: 429 });
  const { id } = await ctx.params;
  const row = await getTransfer(id);
  if (!row) return Response.json({ error: "No such transfer" }, { status: 404 });
  const parsed = patchBody.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Bad step" }, { status: 400 });
  if ("leg" in parsed.data) {
    if (row.kind !== "plan" || !row.legs) return Response.json({ error: "Not a plan transfer" }, { status: 409 });
    const { leg, tx, arrived, final } = parsed.data;
    const target = row.legs.find((l) => l.id === leg);
    if (!target) return Response.json({ error: "No such leg" }, { status: 404 });
    if (tx && !(await verifyUserTx(target.chainId, tx as `0x${string}`, row.userAddress as `0x${string}`))) {
      return Response.json({ error: "That transaction isn't yours or isn't confirmed yet" }, { status: 422 });
    }
    const legs = row.legs.map((l) => (l.id === leg ? { ...l, state: "done" as const, tx: tx ?? l.tx, ...(arrived ? { arrived } : {}) } : l));
    await patchTransfer(id, { legs, ...(final ? { state: "done", releasedQie: arrived ?? null } : {}) });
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
