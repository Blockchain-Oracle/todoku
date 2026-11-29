import { connection } from "next/server";

import { laneState } from "@/server/lanes";

/** GET /api/lanes → QIE's bridge lanes, live (paused, reserves, the Ethereum lane's allowance today). */
export async function GET(): Promise<Response> {
  await connection();
  return Response.json(await laneState(), { headers: { "cache-control": "public, max-age=10" } });
}
