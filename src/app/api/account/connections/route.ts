import { connection } from "next/server";
import { z } from "zod";

import { clientEnv } from "@/config/env";
import { sessionAddress } from "@/server/auth/session";
import { connectedApps, disconnectApp } from "@/server/oauth/grants";

/**
 * GET    /api/account/connections       AI apps connected to the signed-in wallet (S13b)
 * DELETE /api/account/connections?id=   disconnect one: its tokens stop working at once
 */
export async function GET() {
  await connection();
  const address = await sessionAddress();
  if (!address) return Response.json({ error: { code: "signed_out" } }, { status: 401 });
  return Response.json({ apps: await connectedApps(address) }, { headers: { "cache-control": "private, no-store" } });
}

export async function DELETE(request: Request) {
  await connection();
  if (request.headers.get("origin") !== new URL(clientEnv.NEXT_PUBLIC_APP_URL).origin) {
    return Response.json({ error: { code: "bad_origin" } }, { status: 403 });
  }
  const address = await sessionAddress();
  if (!address) return Response.json({ error: { code: "signed_out" } }, { status: 401 });
  const id = z.string().uuid().safeParse(new URL(request.url).searchParams.get("id"));
  if (!id.success) return Response.json({ error: { code: "bad_request" } }, { status: 400 });
  const done = await disconnectApp(id.data, address);
  return done ? new Response(null, { status: 204 }) : Response.json({ error: { code: "not_found" } }, { status: 404 });
}
