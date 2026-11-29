import { connection } from "next/server";
import { z } from "zod";

import { inboxView } from "@/server/inbox";

/** GET /api/inbox/[orderId]: a bill address's live status (the page polls it while the person sends QIE). */

const id = z.string().uuid();

export async function GET(_request: Request, ctx: { params: Promise<{ orderId: string }> }) {
  await connection();
  const parsed = id.safeParse((await ctx.params).orderId);
  if (!parsed.success) return Response.json({ error: "not_found" }, { status: 404 });
  const inbox = await inboxView(parsed.data);
  if (!inbox) return Response.json({ error: "not_found" }, { status: 404 });
  return Response.json({ inbox }, { headers: { "cache-control": "no-store" } });
}
