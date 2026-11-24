import { connection } from "next/server";

import { protectedResourceMetadata } from "@/server/oauth/config";
import { OPEN_CORS, preflight } from "@/server/oauth/http";

/** RFC 9728: where AI apps learn that /api/mcp signs in with Todoku (S13b). */
export async function GET() {
  await connection();
  return Response.json(protectedResourceMetadata(), { headers: { ...OPEN_CORS, "cache-control": "public, max-age=300" } });
}

export const OPTIONS = preflight;
