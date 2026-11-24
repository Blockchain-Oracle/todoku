import { connection } from "next/server";
import type { Hex } from "viem";
import { z } from "zod";

import { consentCall } from "@/server/oauth/consent";
import { approveRequest } from "@/server/oauth/grants";

/** POST /api/oauth/authorize/approve: the signed message becomes a one-time code for the app (S13b). */
export async function POST(request: Request) {
  await connection();
  const call = await consentCall(request, z.object({ signature: z.string().regex(/^0x[0-9a-fA-F]+$/) }));
  if (!call.ok) return call.response;
  const result = await approveRequest(call.body.requestId, call.body.signature as Hex);
  if (!result.ok) return Response.json({ error: result.error }, { status: result.error === "bad_signature" ? 401 : 410 });
  return Response.json({ redirect: result.redirect }, { headers: { "cache-control": "no-store" } });
}
