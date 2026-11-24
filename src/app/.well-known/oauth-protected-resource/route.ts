import { connection } from "next/server";

import { protectedResourceMetadata } from "@/server/oauth/config";
import { OPEN_CORS, preflight } from "@/server/oauth/http";

/** RFC 9728 at the root, for clients that don't add the path: the same document as /.well-known/oauth-protected-resource/api/mcp. */
export async function GET() {
  await connection();
  return Response.json(protectedResourceMetadata(), { headers: { ...OPEN_CORS, "cache-control": "public, max-age=300" } });
}

export const OPTIONS = preflight;
