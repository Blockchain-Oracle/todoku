import { connection } from "next/server";

import { clientEnv } from "@/config/env";
import { sessionAddress } from "@/server/auth/session";
import { orderHistoryCsv } from "@/server/orders/history";

/** GET /api/orders/export: the signed-in wallet's orders as a CSV download (C7). */
export async function GET(): Promise<Response> {
  await connection();
  const address = await sessionAddress();
  if (!address) return Response.json({ error: { code: "signed_out" } }, { status: 401 });
  // The public origin is baked in at build time; behind the proxy the request's own origin is the container's.
  const csv = await orderHistoryCsv(address, clientEnv.NEXT_PUBLIC_APP_URL);
  const day = new Date().toISOString().slice(0, 10);
  return new Response(csv, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="todoku-orders-${day}.csv"`,
      "cache-control": "private, no-store",
    },
  });
}
