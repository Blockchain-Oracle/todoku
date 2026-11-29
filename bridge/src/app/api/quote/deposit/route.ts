import { connection } from "next/server";
import { getAddress, isAddress } from "viem";
import { z } from "zod";

import { BSC_CHAIN_ID, BSC_LANE } from "@/engine/lanes";
import { vmOf } from "@/engine/vm";
import { relayQuote, RouterError } from "@/server/quote/relay";
import { clientIp, rateLimit } from "@/server/rate-limit";

const body = z.object({
  from: z.object({ chainId: z.number().int(), address: z.string().min(1).max(64) }),
  amount: z.string().regex(/^\d{1,40}$/),
  /** The person's EVM address: WQIE lands there on BNB Chain, they sign the release, and refunds come back to it. */
  user: z.string().refine((v) => isAddress(v)),
  slippageBps: z.number().int().min(10).max(200).nullable().default(null),
});

/**
 * POST /api/quote/deposit → a Relay deposit address for "send from an exchange or another wallet" (revamp A3): the
 * money can come from anywhere on the source chain; Relay watches the address and delivers WQIE on BNB Chain to the
 * person's own address, where they sign QIE's release as usual. Refunds go to their own address on the source chain.
 */
export async function POST(request: Request): Promise<Response> {
  await connection();
  if (!rateLimit(`deposit:${clientIp(request)}`, 10, 60_000).ok) return Response.json({ error: "Slow down a little" }, { status: 429 });
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success || vmOf(parsed.data.from.chainId) !== "evm") return Response.json({ error: "Bad request" }, { status: 400 });
  const b = parsed.data;
  const user = getAddress(b.user);
  try {
    const q = await relayQuote(
      {
        user,
        recipient: user,
        originChainId: b.from.chainId,
        originCurrency: b.from.address,
        destinationChainId: BSC_CHAIN_ID,
        destinationCurrency: BSC_LANE.bscWqie,
        amount: b.amount,
        topupGasUsd6: 20_000,
        slippageBps: b.slippageBps,
        lane: "bsc",
        useDepositAddress: true,
      },
      AbortSignal.timeout(15_000),
    );
    if (!q.depositAddress || !q.requestId) return Response.json({ error: "Relay gave no deposit address for this token" }, { status: 422 });
    return Response.json({ address: q.depositAddress, requestId: q.requestId, wqieOut: q.amountOut.toString(), wqieMin: q.amountOutMin.toString(), usdIn: q.usdIn });
  } catch (error) {
    const status = error instanceof RouterError && error.status < 500 ? 422 : 502;
    return Response.json({ error: error instanceof Error ? error.message : "Relay didn't answer" }, { status });
  }
}
