import { connection } from "next/server";
import { z } from "zod";

import { listAgents, setAgentStatus } from "@/server/agents";
import { requireOperator } from "@/server/auth/session";

/** /api/ops/agents (operators only): every agent with its sales; POST suspends or reinstates one (C10). */

const body = z.object({
  wallet: z.string().regex(/^0x[0-9a-fA-F]{40}$/),
  status: z.enum(["active", "suspended"]),
  reason: z.string().max(200).nullable().optional(),
});

export async function GET() {
  await connection();
  const auth = await requireOperator();
  if ("response" in auth) return auth.response;
  return Response.json({ agents: await listAgents() }, { headers: { "cache-control": "no-store, private" } });
}

export async function POST(request: Request) {
  await connection();
  const auth = await requireOperator();
  if ("response" in auth) return auth.response;
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: { code: "bad_request" } }, { status: 400 });
  const ok = await setAgentStatus(parsed.data.wallet, parsed.data.status, parsed.data.reason ?? null);
  if (!ok) return Response.json({ error: { code: "not_found" } }, { status: 404 });
  console.log(`[ops] ${auth.address} set agent ${parsed.data.wallet} to ${parsed.data.status}`);
  return Response.json({ ok: true });
}
