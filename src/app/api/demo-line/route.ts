import { connection } from "next/server";

import { demoLineInfo } from "@/server/demo-line";

/** GET /api/demo-line: what "Try it from anywhere" can offer here (never the number itself). */
export async function GET(): Promise<Response> {
  await connection();
  return Response.json(demoLineInfo(), { headers: { "cache-control": "public, max-age=60" } });
}
