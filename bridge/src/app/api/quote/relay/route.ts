import { connection } from "next/server";
import { getAddress, isAddress } from "viem";
import { z } from "zod";

import { ETHEREUM_CHAIN_ID } from "@/engine/lanes";
import { isVmAddress, vmOf } from "@/engine/vm";
import { wantsPermit } from "@/server/quote/gas";
import { relayQuote, RouterError } from "@/server/quote/relay";
import { clientIp, rateLimit } from "@/server/rate-limit";

const token = z.object({ chainId: z.number().int(), address: z.string().min(1).max(64) });
const body = z.object({
  from: token,
  to: token,
  amount: z.string().regex(/^\d{1,40}$/),
  user: z.string().refine((v) => isAddress(v)),
  /** The route's last leg, sent to someone else: Relay pays them (never the browser's choice of anyone else). */
  recipient: z.string().max(80).nullable().optional(),
  /** The sending wallet when this leg leaves Solana, Tron or TON. */
  origin: z.string().max(80).optional(),
  slippageBps: z.number().int().min(10).max(200).nullable().default(null),
});

const json = (value: unknown, init?: ResponseInit) =>
  new Response(JSON.stringify(value, (_k, v) => (typeof v === "bigint" ? v.toString() : v)), { ...init, headers: { "content-type": "application/json" } });

/**
 * POST /api/quote/relay → one Relay quote, for the leg that runs after a bridge step (QIE → WQIE on BNB Chain →
 * anything): priced again when it runs, with the amount that actually arrived. Paid to the user's own address.
 */
export async function POST(request: Request): Promise<Response> {
  await connection();
  if (!rateLimit(`quote:${clientIp(request)}`, 30, 60_000).ok) return json({ error: "Too many quotes, try again in a moment" }, { status: 429 });
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return json({ error: "Bad quote request" }, { status: 400 });
  const b = parsed.data;
  const user = getAddress(b.user);
  try {
    const quote = await relayQuote(
      {
        user,
        recipient: b.recipient ? (vmOf(b.to.chainId) === "evm" ? getAddress(b.recipient) : b.recipient) : user,
        origin: b.origin && vmOf(b.from.chainId) !== "evm" && isVmAddress(vmOf(b.from.chainId), b.origin) ? b.origin : undefined,
        originChainId: b.from.chainId,
        originCurrency: b.from.address,
        destinationChainId: b.to.chainId,
        destinationCurrency: b.to.address,
        amount: b.amount,
        topupGasUsd6: null,
        slippageBps: b.slippageBps,
        lane: b.from.chainId === ETHEREUM_CHAIN_ID ? "eth" : "bsc",
        // A first leg priced again (a retry) stays gasless when the person still lacks the source chain's coin.
        usePermit: await wantsPermit({ chainId: b.from.chainId, address: b.from.address, symbol: "", name: "", decimals: 6 }, user).catch(() => false),
      },
      AbortSignal.timeout(15_000),
    );
    return json(quote);
  } catch (error) {
    if (error instanceof RouterError && error.status < 500) return json({ error: error.message, minAmount: error.minAmount }, { status: 422 });
    console.error("[api/quote/relay]", error);
    return json({ error: "Relay isn't answering right now" }, { status: 502 });
  }
}
