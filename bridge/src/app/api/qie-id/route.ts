import { connection } from "next/server";
import { isAddress } from "viem";

import { qieNameFor } from "@/server/qie-id";

/** GET /api/qie-id?address=0x… → { name: "abu.qie" | null }. */
export async function GET(request: Request): Promise<Response> {
  await connection();
  const address = new URL(request.url).searchParams.get("address") ?? "";
  if (!isAddress(address)) return Response.json({ error: "address required" }, { status: 400 });
  try {
    return Response.json({ name: await qieNameFor(address) }, { headers: { "cache-control": "public, max-age=600" } });
  } catch {
    return Response.json({ name: null, error: "QIE ID isn't answering" }, { status: 502 });
  }
}
