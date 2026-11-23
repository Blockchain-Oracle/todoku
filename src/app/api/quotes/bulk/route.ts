import { connection } from "next/server";
import { z } from "zod";

import { LIMITS } from "@/config/constants";
import { sessionAddress } from "@/server/auth/session";
import { rateLimit } from "@/server/rate-limit";
import { GuardError, QUOTE_ERROR_STATUS, QuoteError, createBulkQuote, errorLine } from "@/server/orders/service";

/**
 * POST /api/quotes/bulk: an agent's bulk sale (C10). Every line is checked and verified, then priced and signed as
 * one quote: one payment for all of them, a status per line afterwards. A problem names its line.
 */

const line = z.object({
  serviceId: z.string().min(1),
  recipient: z.string().max(32).optional(),
  amountLocal: z.number().positive().max(10_000_000).optional(),
  planCode: z.string().max(64).optional(),
  meterType: z.enum(["prepaid", "postpaid"]).optional(),
  subscriptionType: z.enum(["renew", "change"]).optional(),
  quantity: z.number().int().min(1).max(12).optional(),
  contactPhone: z.string().max(20).optional(),
  customerLabel: z.string().max(80).optional(),
  confirmRepeat: z.boolean().optional(),
});

const body = z.object({
  payer: z.string().regex(/^0x[0-9a-fA-F]{40}$/),
  asset: z.enum(["QIE", "QUSDC"]),
  lines: z.array(line).min(1).max(LIMITS.maxBulkLines),
});

/**
 * A bulk sale verifies each line with the provider: fewer per minute than single quotes. Counted per signed-in
 * wallet, since many shops can share one mobile network address.
 */
const BULK_PER_MINUTE = 10;

export async function POST(request: Request): Promise<Response> {
  await connection();
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ error: { code: "bad_request", message: "Check the lines and try again" } }, { status: 400 });
  }
  // Only the shop's own signed-in wallet books a bulk sale in its name.
  const wallet = await sessionAddress();
  if (!wallet || wallet.toLowerCase() !== parsed.data.payer.toLowerCase()) {
    return Response.json({ error: { code: "signed_out", message: "Sign in with your shop's wallet to sell" } }, { status: 401 });
  }
  const limited = rateLimit(`quotes-bulk:${wallet.toLowerCase()}`, BULK_PER_MINUTE, 60_000);
  if (!limited.ok) {
    return Response.json(
      { error: { code: "rate_limited", message: "Too many tries. Wait a minute" } },
      { status: 429, headers: { "retry-after": String(limited.retryAfterSeconds) } },
    );
  }
  try {
    const quote = await createBulkQuote(parsed.data);
    return Response.json({ quote, serverNow: Math.floor(Date.now() / 1000) });
  } catch (error) {
    if (error instanceof QuoteError || error instanceof GuardError) {
      return Response.json(
        { error: { code: error.code, message: error.message, line: errorLine(error) ?? null } },
        { status: QUOTE_ERROR_STATUS[error.code] ?? 400 },
      );
    }
    console.error("[quotes/bulk] unexpected error", error);
    return Response.json({ error: { code: "unexpected", message: "Something went wrong" } }, { status: 500 });
  }
}
