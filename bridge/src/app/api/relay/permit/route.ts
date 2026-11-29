import { connection } from "next/server";
import { isHex } from "viem";
import { z } from "zod";

import { parseRelayQuote } from "@/engine/routers/relay";
import { PERMIT_ENDPOINT, relayPostSignature, RouterError } from "@/server/quote/relay";
import { clientIp, rateLimit } from "@/server/rate-limit";

const body = z.object({
  endpoint: z.string().regex(PERMIT_ENDPOINT),
  body: z.record(z.string(), z.unknown()),
  signature: z.string().refine((v) => isHex(v) && v.length >= 130 && v.length <= 300),
});

/**
 * POST /api/relay/permit { endpoint, body, signature } → Relay takes a gasless-USDC signature (the key stays on the
 * server). Answers { steps } when Relay wants transactions sent next (same-chain permits), else { steps: [] }.
 */
export async function POST(request: Request): Promise<Response> {
  await connection();
  if (!rateLimit(`permit:${clientIp(request)}`, 10, 60_000).ok) return Response.json({ error: "Slow down a little" }, { status: 429 });
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Bad signature request" }, { status: 400 });
  try {
    const answer = (await relayPostSignature(parsed.data.endpoint, parsed.data.body, parsed.data.signature, AbortSignal.timeout(20_000))) as { steps?: unknown[] } | null;
    // Follow-up transaction steps come in the quote's own shape; read them with the same parser.
    const steps = answer?.steps?.length ? parseRelayQuote({ steps: answer.steps, fees: {}, details: { currencyOut: { amount: "0" } } }, "bsc").steps : [];
    return Response.json({ steps: steps.filter((s) => s.tx) });
  } catch (error) {
    const status = error instanceof RouterError && error.status < 500 ? 422 : 502;
    return Response.json({ error: error instanceof Error ? error.message : "Relay didn't take the signature" }, { status });
  }
}
