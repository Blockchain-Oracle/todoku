import { connection } from "next/server";

import { z } from "zod";

import { consentCall } from "@/server/oauth/consent";
import { denyRequest } from "@/server/oauth/grants";

/** POST /api/oauth/authorize/deny: the wallet owner said no; the app hears access_denied (S13b). */
export async function POST(request: Request) {
  await connection();
  const call = await consentCall(request, z.object({}));
  if (!call.ok) return call.response;
  const redirect = await denyRequest(call.body.requestId);
  if (!redirect) return Response.json({ error: "expired" }, { status: 410 });
  return Response.json({ redirect }, { headers: { "cache-control": "no-store" } });
}
