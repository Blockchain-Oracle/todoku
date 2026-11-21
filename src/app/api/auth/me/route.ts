import { connection } from "next/server";

import { getSession, isOperator } from "@/server/auth/session";

/** GET /api/auth/me: who is signed in on this browser, if anyone. */
export async function GET() {
  await connection();
  const session = await getSession();
  const address = session.address ?? null;
  return Response.json(
    { address, isOperator: isOperator(address) },
    { headers: { "cache-control": "private, no-store" } },
  );
}
