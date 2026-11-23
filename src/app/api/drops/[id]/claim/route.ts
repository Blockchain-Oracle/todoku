import { connection } from "next/server";
import { isAddress } from "viem";
import { z } from "zod";

import { DROP } from "@/config/constants";
import { claimDrop, claimOf } from "@/server/drops";
import { clientIp, rateLimit } from "@/server/rate-limit";

import { dropFailure } from "@/server/drops/http";

/**
 * /api/drops/[id]/claim (C13). POST claims with a signature from the claimer's wallet (no session, no gas): the
 * server checks it, the rules and the pot, then the operator takes one claim's worth out of the pot. GET tells a
 * wallet whether it already has a claim on this drop (so the page shows it instead of the form).
 */

const body = z.object({
  wallet: z.string(),
  phone: z.string().max(20),
  network: z.enum(["mtn", "airtel", "glo", "9mobile"]).nullable().optional(),
  issuedAt: z.number().int(),
  signature: z.string().regex(/^0x[0-9a-fA-F]+$/),
});

export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  await connection();
  const ip = rateLimit(`drop-claim-ip:${clientIp(request)}`, DROP.claimsPerIpPerTenMinutes, 10 * 60_000);
  if (!ip.ok) return Response.json({ error: { code: "slow_down", message: "Too many tries from here. Wait a few minutes" } }, { status: 429 });
  const b = body.safeParse(await request.json().catch(() => null));
  if (!b.success) return Response.json({ error: { code: "bad_request", message: "Enter your number and sign again" } }, { status: 400 });
  const perWallet = rateLimit(`drop-claim-wallet:${b.data.wallet.toLowerCase()}`, 3, 60_000);
  if (!perWallet.ok) return Response.json({ error: { code: "slow_down", message: "Wait a moment and try again" } }, { status: 429 });
  try {
    const claim = await claimDrop({ ...b.data, signature: b.data.signature as `0x${string}`, dropId: (await ctx.params).id });
    return Response.json({ claim }, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    return dropFailure(error);
  }
}

export async function GET(request: Request, ctx: { params: Promise<{ id: string }> }) {
  await connection();
  const wallet = new URL(request.url).searchParams.get("wallet") ?? "";
  if (!isAddress(wallet)) return Response.json({ claim: null });
  return Response.json({ claim: await claimOf((await ctx.params).id, wallet) }, { headers: { "cache-control": "no-store" } });
}
