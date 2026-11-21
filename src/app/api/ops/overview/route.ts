import { connection } from "next/server";

import { requireOperator } from "@/server/auth/session";
import { opsOverview } from "@/server/ops/console";

/** GET /api/ops/overview: everything the operator console shows (operators only). */
export async function GET() {
  await connection();
  const auth = await requireOperator();
  if ("response" in auth) return auth.response;
  return Response.json(await opsOverview(), { headers: { "cache-control": "private, no-store" } });
}
