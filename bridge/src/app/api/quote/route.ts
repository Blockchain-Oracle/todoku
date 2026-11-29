import { connection } from "next/server";
import { getAddress, isAddress } from "viem";
import { z } from "zod";

import { isVmAddress, vmOf } from "@/engine/vm";
import { quoteRoutes } from "@/server/quote";
import { clientIp, rateLimit } from "@/server/rate-limit";

const token = z.object({
  chainId: z.number().int(),
  address: z.string().min(1).max(64),
  symbol: z.string().min(1).max(24),
  name: z.string().max(80).default(""),
  decimals: z.number().int().min(0).max(36),
  logo: z.string().max(400).optional(),
});

const body = z.object({
  from: token,
  to: token,
  amount: z.string().regex(/^\d{1,40}$/),
  user: z.string().refine((v) => isAddress(v)).optional(),
  /** Someone else (or, on a Solana/Tron/TON destination, the address there): checked against that chain's VM below. */
  recipient: z.string().max(80).optional(),
  /** The sending wallet on a Solana, Tron or TON source. */
  origin: z.string().max(80).optional(),
  slippageBps: z.number().int().min(10).max(200).nullable().default(null),
});

/** bigint-safe JSON: amounts travel as decimal strings. */
const json = (value: unknown, init?: ResponseInit) =>
  new Response(JSON.stringify(value, (_k, v) => (typeof v === "bigint" ? v.toString() : v)), {
    ...init,
    headers: { "content-type": "application/json", ...(init?.headers ?? {}) },
  });

/** POST /api/quote → every route into QIE for this input, ranked. 30 quotes a minute per visitor. */
export async function POST(request: Request): Promise<Response> {
  await connection();
  const limited = rateLimit(`quote:${clientIp(request)}`, 30, 60_000);
  if (!limited.ok) return json({ error: "Too many quotes, try again in a moment" }, { status: 429, headers: { "retry-after": String(limited.retryAfterSeconds) } });
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return json({ error: "Bad quote request" }, { status: 400 });
  const b = parsed.data;
  const toVm = vmOf(b.to.chainId);
  const fromVm = vmOf(b.from.chainId);
  if (b.recipient && !isVmAddress(toVm, b.recipient)) return json({ error: "That address isn't on the chain you're sending to" }, { status: 400 });
  if (b.origin && (fromVm === "evm" || !isVmAddress(fromVm, b.origin))) return json({ error: "Bad sending wallet" }, { status: 400 });
  const input = {
    ...b,
    user: b.user ? getAddress(b.user) : undefined,
    recipient: b.recipient ? (toVm === "evm" ? getAddress(b.recipient) : b.recipient.trim()) : undefined,
    origin: b.origin?.trim(),
  };
  try {
    return json(await quoteRoutes(input, AbortSignal.timeout(15_000), clientIp(request)));
  } catch (error) {
    console.error("[api/quote]", error);
    return json({ error: "Routes are unavailable right now" }, { status: 502 });
  }
}
