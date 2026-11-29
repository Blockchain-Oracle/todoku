import { connection } from "next/server";
import { getAddress, isAddress } from "viem";
import { z } from "zod";

import { COVER_UNITS, type CoverStep, coverUnits } from "@/config/gas";
import { db } from "@/server/db/client";
import { drips } from "@/server/db/schema";
import { evaluateBurnDrip, evaluatePlanDrip, evaluateStepDrip, stepCoverKey } from "@/server/drip/policy";
import { enqueueDrip } from "@/server/jobs/queues";
import { clientIp, rateLimit } from "@/server/rate-limit";
import { getTransfer } from "@/server/transfers/store";

const body = z.union([
  /** A transfer's own step: the lane's release, or a plan's Relay leg after its bridge step. */
  z.object({ transferId: z.string().regex(/^t_[a-z0-9]{12,32}$/) }),
  /** Gas before a step the person signs (a source chain, or a step on QIE), proved by what they hold there. */
  z.object({
    /** Every step this route signs on that chain (a cover is once a day per chain, so it pays for all of them). */
    steps: z.array(z.enum(Object.keys(COVER_UNITS) as [CoverStep, ...CoverStep[]])).min(1).max(4),
    chainId: z.number().int(),
    user: z.string().refine((v) => isAddress(v)),
    token: z.string().refine((v) => isAddress(v)),
  }),
]);

/** POST /api/drip → Todoku's fee-cover wallet sends a little gas when the chain proves the reason (graph drip rules). */
export async function POST(request: Request): Promise<Response> {
  await connection();
  const ip = clientIp(request);
  if (!rateLimit(`drip:${ip}`, 5, 60_000).ok) return Response.json({ error: "Slow down a little" }, { status: 429 });
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Bad request" }, { status: 400 });

  let key: string;
  let to: string;
  let verdict;
  if ("transferId" in parsed.data) {
    const t = await getTransfer(parsed.data.transferId);
    if (!t) return Response.json({ error: "No such transfer" }, { status: 404 });
    verdict = t.kind === "plan" ? await evaluatePlanDrip(t, ip) : await evaluateBurnDrip(t, ip);
    key = t.id;
    to = t.userAddress;
  } else {
    const user = getAddress(parsed.data.user);
    verdict = await evaluateStepDrip({ user, chainId: parsed.data.chainId, token: parsed.data.token, units: coverUnits(parsed.data.steps), ip });
    key = stepCoverKey(user, parsed.data.chainId);
    to = user.toLowerCase();
  }
  if (!verdict.ok) return Response.json({ error: verdict.copy }, { status: verdict.status });
  const [row] = await db()
    .insert(drips)
    .values({ transferId: key, chainId: verdict.chainId, toAddress: to, amountWei: verdict.amountWei.toString(), reason: verdict.reason, ip })
    .onConflictDoNothing()
    .returning({ id: drips.id });
  if (!row) return Response.json({ error: "Fee cover is already on its way" }, { status: 409 });
  await enqueueDrip({ dripId: row.id });
  return Response.json({ ok: true, chainId: verdict.chainId, amountWei: verdict.amountWei.toString() }, { status: 202 });
}
