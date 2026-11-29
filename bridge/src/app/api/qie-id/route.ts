import { connection } from "next/server";
import { isAddress } from "viem";

import { addressForQieName, qieNameFor } from "@/server/qie-id";

/** GET /api/qie-id?address=0x… → { name: "abu.qie" | null }; ?name=abu.qie → { address: "0x…" | null }. */
export async function GET(request: Request): Promise<Response> {
  await connection();
  const params = new URL(request.url).searchParams;
  const name = params.get("name");
  if (name) {
    try {
      return Response.json({ address: await addressForQieName(name) }, { headers: { "cache-control": "public, max-age=600" } });
    } catch {
      return Response.json({ address: null, error: "QIE isn't answering" }, { status: 502 });
    }
  }
  const address = params.get("address") ?? "";
  if (!isAddress(address)) return Response.json({ error: "address required" }, { status: 400 });
  try {
    return Response.json({ name: await qieNameFor(address) }, { headers: { "cache-control": "public, max-age=600" } });
  } catch {
    return Response.json({ name: null, error: "QIE ID isn't answering" }, { status: 502 });
  }
}
