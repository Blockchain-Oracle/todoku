import { connection } from "next/server";
import { z } from "zod";

import { sessionAddress } from "@/server/auth/session";
import { HISTORY_FILTERS, orderHistory } from "@/server/orders/history";

/** GET /api/orders?filter=&kind=&cursor=: the signed-in wallet's orders, newest first (C7). */

const query = z.object({
  filter: z.enum(HISTORY_FILTERS).default("all"),
  kind: z.enum(["airtime", "data", "electricity", "tv", "exam"]).optional(),
  cursor: z.string().max(200).optional(),
});

export async function GET(request: Request): Promise<Response> {
  await connection();
  const address = await sessionAddress();
  if (!address) return Response.json({ error: { code: "signed_out" } }, { status: 401 });
  const q = query.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!q.success) return Response.json({ error: { code: "bad_request" } }, { status: 400 });
  const page = await orderHistory(address, q.data);
  return Response.json(page, { headers: { "cache-control": "private, no-store" } });
}
