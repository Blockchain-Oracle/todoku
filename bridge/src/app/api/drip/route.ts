import { connection } from "next/server";
import { z } from "zod";

import { db } from "@/server/db/client";
import { drips } from "@/server/db/schema";
import { evaluateBurnDrip, evaluatePlanDrip } from "@/server/drip/policy";
import { enqueueDrip } from "@/server/jobs/queues";
import { clientIp, rateLimit } from "@/server/rate-limit";
import { getTransfer } from "@/server/transfers/store";

const body = z.object({ transferId: z.string().regex(/^t_[a-z0-9]{12,32}$/) });

/** POST /api/drip { transferId } → cover the burn's network fee when the chain proves the reason (graph drip rules). */
export async function POST(request: Request): Promise<Response> {
  await connection();
  const ip = clientIp(request);
  if (!rateLimit(`drip:${ip}`, 5, 60_000).ok) return Response.json({ error: "Slow down a little" }, { status: 429 });
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Bad request" }, { status: 400 });
  const t = await getTransfer(parsed.data.transferId);
  if (!t) return Response.json({ error: "No such transfer" }, { status: 404 });
  const verdict = t.kind === "plan" ? await evaluatePlanDrip(t, ip) : await evaluateBurnDrip(t, ip);
  if (!verdict.ok) return Response.json({ error: verdict.copy }, { status: verdict.status });
  const [row] = await db()
    .insert(drips)
    .values({ transferId: t.id, chainId: verdict.chainId, toAddress: t.userAddress, amountWei: verdict.amountWei.toString(), reason: verdict.reason, ip })
    .onConflictDoNothing()
    .returning({ id: drips.id });
  if (!row) return Response.json({ error: "Fee cover is already on its way" }, { status: 409 });
  await enqueueDrip({ dripId: row.id });
  return Response.json({ ok: true, chainId: verdict.chainId, amountWei: verdict.amountWei.toString() }, { status: 202 });
}
