import { eq, inArray } from "drizzle-orm";
import { connection } from "next/server";

import { getSession } from "@/server/auth/session";
import { db } from "@/server/db/client";
import { beneficiaries, oauthGrants, oauthTokens, reminders, telegramLinks } from "@/server/db/schema";

/**
 * POST /api/account/delete: "Delete my data" (S5, expected feature). Removes what Todoku keeps about the signed-in
 * wallet beyond its orders: saved numbers, the Telegram link and its reminders, and every AI-app connection. Orders
 * stay as anonymised records (the escrow's history is on chain anyway). Then signs out.
 */
export async function POST(): Promise<Response> {
  await connection();
  const session = await getSession();
  const wallet = session.address?.toLowerCase();
  if (!wallet) return Response.json({ error: { code: "signed_out", message: "Sign in first" } }, { status: 401 });

  await db().transaction(async (tx) => {
    await tx.delete(beneficiaries).where(eq(beneficiaries.wallet, wallet));
    await tx.delete(reminders).where(eq(reminders.wallet, wallet));
    await tx.delete(telegramLinks).where(eq(telegramLinks.wallet, wallet));
    const grants = await tx.select({ id: oauthGrants.id }).from(oauthGrants).where(eq(oauthGrants.wallet, wallet));
    if (grants.length) {
      await tx.delete(oauthTokens).where(inArray(oauthTokens.grantId, grants.map((g) => g.id)));
      await tx.delete(oauthGrants).where(eq(oauthGrants.wallet, wallet));
    }
  });
  session.destroy();
  return Response.json({ deleted: true });
}
