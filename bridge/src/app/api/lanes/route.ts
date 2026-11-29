import { connection } from "next/server";

import { laneState } from "@/server/lanes";

/** GET /api/lanes → QIE's bridge lanes, live (paused, reserves, the Ethereum lane's allowance today). */
export async function GET(request: Request): Promise<Response> {
  await connection();
  // ?fresh=1 re-reads the chain (right before a burn: the lane may have paused or filled up since the quote).
  const fresh = new URL(request.url).searchParams.get("fresh") === "1";
  return Response.json(await laneState(fresh), { headers: { "cache-control": fresh ? "no-store" : "public, max-age=10" } });
}
