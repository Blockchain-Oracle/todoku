import { connection } from "next/server";
import { z } from "zod";

import { clientEnv } from "@/config/env";
import { agentRow, agentSalesCsv } from "@/server/agents";
import { sessionAddress } from "@/server/auth/session";

/** GET /api/agent/sales?from=YYYY-MM-DD&to=YYYY-MM-DD: the agent's sales as CSV, Lagos dates (C10). */

/** A real calendar date: `2026-02-31` matches the pattern but isn't one (Postgres would refuse it). */
const day = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((d) => {
    const t = new Date(`${d}T00:00:00Z`);
    return !Number.isNaN(t.getTime()) && t.toISOString().startsWith(d);
  }, "Not a date")
  .optional();

export async function GET(request: Request): Promise<Response> {
  await connection();
  const wallet = await sessionAddress();
  if (!wallet) return Response.json({ error: { code: "signed_out" } }, { status: 401 });
  if (!(await agentRow(wallet))) return Response.json({ error: { code: "not_agent" } }, { status: 404 });
  const url = new URL(request.url);
  const from = day.safeParse(url.searchParams.get("from") ?? undefined);
  const to = day.safeParse(url.searchParams.get("to") ?? undefined);
  if (!from.success || !to.success) return Response.json({ error: { code: "bad_request" } }, { status: 400 });
  const csv = await agentSalesCsv(wallet, clientEnv.NEXT_PUBLIC_APP_URL, from.data, to.data);
  const name = from.data || to.data ? `${from.data ?? "start"}-to-${to.data ?? "today"}` : new Date().toISOString().slice(0, 10);
  return new Response(csv, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="todoku-sales-${name}.csv"`,
      "cache-control": "private, no-store",
    },
  });
}
