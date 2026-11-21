import { connection } from "next/server";

import { getSession } from "@/server/auth/session";

/** POST /api/auth/logout: forget the signed-in wallet on this browser. */
export async function POST() {
  await connection();
  const session = await getSession();
  session.destroy();
  return Response.json({ ok: true });
}
