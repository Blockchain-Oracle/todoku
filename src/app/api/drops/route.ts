import { connection } from "next/server";
import { z } from "zod";

import { sessionAddress } from "@/server/auth/session";
import { createDrop, dropsOf } from "@/server/drops";
import { dropFailure } from "@/server/drops/http";
import { rateLimit } from "@/server/rate-limit";

/**
 * /api/drops (C13), signed in: GET lists the wallet's drops; POST starts one and returns its signed funding price
 * (the browser then funds the pot on chain with `fundPotWithQIE` or `fundPotWithQUSDC`).
 */

const NO_STORE = { "cache-control": "no-store, private" };

const create = z.object({
  title: z.string().max(80),
  message: z.string().max(400).optional(),
  kind: z.enum(["airtime", "data"]),
  network: z.enum(["mtn", "airtel", "glo", "9mobile"]).nullable(),
  amountLocal: z.number().positive().optional(),
  planCode: z.string().max(80).optional(),
  claims: z.number().int().positive(),
  hours: z.number().positive(),
  rule: z.enum(["open", "verified"]),
  asset: z.enum(["QIE", "QUSDC"]),
});

export async function GET() {
  await connection();
  const wallet = await sessionAddress();
  if (!wallet) return Response.json({ error: "signed_out" }, { status: 401, headers: NO_STORE });
  return Response.json({ drops: await dropsOf(wallet) }, { headers: NO_STORE });
}

export async function POST(request: Request) {
  await connection();
  const wallet = await sessionAddress();
  if (!wallet) return Response.json({ error: { code: "signed_out", message: "Sign in to start a drop" } }, { status: 401, headers: NO_STORE });
  const limit = rateLimit(`drop-create:${wallet.toLowerCase()}`, 10, 10 * 60_000);
  if (!limit.ok) return Response.json({ error: { code: "slow_down", message: "Too many tries. Wait a few minutes" } }, { status: 429, headers: NO_STORE });
  const body = create.safeParse(await request.json().catch(() => null));
  if (!body.success) return Response.json({ error: { code: "bad_request", message: "Check the drop’s details" } }, { status: 400, headers: NO_STORE });
  try {
    const quote = await createDrop({ ...body.data, funder: wallet });
    return Response.json({ quote }, { headers: NO_STORE });
  } catch (error) {
    return dropFailure(error);
  }
}
