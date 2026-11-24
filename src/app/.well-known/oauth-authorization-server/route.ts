import { connection } from "next/server";

import { authorizationServerMetadata } from "@/server/oauth/config";
import { OPEN_CORS, preflight } from "@/server/oauth/http";

/** RFC 8414: Todoku's sign-in endpoints for AI apps (S13b). */
export async function GET() {
  await connection();
  return Response.json(authorizationServerMetadata(), { headers: { ...OPEN_CORS, "cache-control": "public, max-age=300" } });
}

export const OPTIONS = preflight;
