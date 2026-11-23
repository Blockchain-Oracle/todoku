import { connection } from "next/server";

import { agentDashboard, agentState } from "@/server/agents";
import { sessionAddress } from "@/server/auth/session";

/** GET /api/agent/dashboard: today's sales by Lagos day, the last two weeks, recent sales (C10). Agents only. */
export async function GET() {
  await connection();
  const headers = { "cache-control": "no-store, private" };
  const wallet = await sessionAddress();
  if (!wallet) return Response.json({ error: "signed_out" }, { status: 401, headers });
  const state = await agentState(wallet);
  if (!state) return Response.json({ error: "not_agent" }, { status: 404, headers });
  return Response.json(await agentDashboard(state), { headers });
}
