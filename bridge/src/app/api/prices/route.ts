import { connection } from "next/server";
import { z } from "zod";

import { prices } from "@/server/prices";

const body = z.object({ keys: z.array(z.string().max(120)).max(400) });

/** POST /api/prices { keys: ["coingecko:ethereum", "base:0x…"] } → { prices: { key: usd } }. */
export async function POST(request: Request): Promise<Response> {
  await connection();
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "keys required" }, { status: 400 });
  return Response.json({ prices: await prices([...new Set(parsed.data.keys)]) });
}
