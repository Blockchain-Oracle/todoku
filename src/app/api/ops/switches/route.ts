import { connection } from "next/server";
import { z } from "zod";

import { requireOperator } from "@/server/auth/session";
import { setSwitch } from "@/server/ops/console";

/** POST /api/ops/switches: pause or resume a part of Todoku (operators only). */

const body = z.object({
  key: z.string().regex(/^[a-z_]+(:[A-Za-z0-9_-]+)?$/).max(64),
  enabled: z.boolean(),
  reason: z.string().max(200).nullable().optional(),
});

export async function POST(request: Request) {
  await connection();
  const auth = await requireOperator();
  if ("response" in auth) return auth.response;
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: { code: "bad_request" } }, { status: 400 });
  await setSwitch(parsed.data.key, parsed.data.enabled, parsed.data.reason ?? null, auth.address);
  return Response.json({ ok: true });
}
