import { connection } from "next/server";
import { getAddress, isAddress } from "viem";
import { z } from "zod";

import { QIE_CONTRACTS } from "@/config/qie";
import { clientIp, rateLimit } from "@/server/rate-limit";

/**
 * POST /api/dex/swap → a QIEDEX swap on QIE, built by QIEDEX's Swap API for the user's own wallet to sign (it never
 * signs or sends anything). Only ever hands back a call to the QIEDEX router, and an approval on the token sold.
 */

const QIEDEX_API = "https://api.dex.qie.digital";
const NATIVE = "0x0000000000000000000000000000000000000000";

const body = z.object({
  tokenIn: z.string().refine(isAddress),
  tokenOut: z.string().refine(isAddress),
  amount: z.string().regex(/^\d{1,40}$/),
  user: z.string().refine(isAddress),
  slippageBps: z.number().int().min(10).max(500).default(100),
});

interface Tx {
  to: string;
  data: string;
  value: string;
}

const dexName = (address: string) => (address.toLowerCase() === NATIVE ? "QIE" : getAddress(address));

export async function POST(request: Request): Promise<Response> {
  await connection();
  if (!rateLimit(`dex:${clientIp(request)}`, 20, 60_000).ok) return Response.json({ error: "Slow down a little" }, { status: 429 });
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Bad swap" }, { status: 400 });
  const b = parsed.data;
  const user = getAddress(b.user);

  const url = new URL("/swap", QIEDEX_API);
  url.search = new URLSearchParams({
    tokenIn: dexName(b.tokenIn),
    tokenOut: dexName(b.tokenOut),
    amountIn: b.amount,
    slippageBps: String(b.slippageBps),
    recipient: user,
    from: user,
    deadline: "900",
    simulate: "false",
    approve: "exact",
  }).toString();
  const response = await fetch(url, { signal: AbortSignal.timeout(12_000), cache: "no-store" }).catch(() => null);
  const out = (await response?.json().catch(() => null)) as {
    amountOut?: string;
    minAmountOut?: string;
    tx?: Tx;
    approval?: { needed?: boolean; tx?: Tx };
    error?: string;
  } | null;
  if (!response?.ok || !out?.tx) return Response.json({ error: out?.error ?? "QIEDEX couldn't build this swap right now" }, { status: 503 });

  if (out.tx.to.toLowerCase() !== QIE_CONTRACTS.qiedexRouter.toLowerCase()) return Response.json({ error: "Unexpected swap target" }, { status: 502 });
  const approval = out.approval?.needed ? out.approval.tx : null;
  if (approval && approval.to.toLowerCase() !== b.tokenIn.toLowerCase()) return Response.json({ error: "Unexpected approval target" }, { status: 502 });

  return Response.json({ amountOut: out.amountOut, minAmountOut: out.minAmountOut, approval, tx: out.tx });
}
