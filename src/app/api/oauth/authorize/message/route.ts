import { connection } from "next/server";
import { getAddress, isAddress } from "viem";
import { z } from "zod";

import { consentCall } from "@/server/oauth/consent";
import { messageFor } from "@/server/oauth/grants";

/** POST /api/oauth/authorize/message: the exact message this wallet signs to connect the app (S13b). */
export async function POST(request: Request) {
  await connection();
  const call = await consentCall(request, z.object({ address: z.string().refine(isAddress) }));
  if (!call.ok) return call.response;
  const message = await messageFor(call.body.requestId, getAddress(call.body.address));
  if (!message) return Response.json({ error: "expired" }, { status: 410 });
  return Response.json({ message }, { headers: { "cache-control": "no-store" } });
}
