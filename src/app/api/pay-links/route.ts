import { connection } from "next/server";
import { z } from "zod";

import { PAY_LINK } from "@/config/constants";
import { sessionAddress } from "@/server/auth/session";
import { GuardError, QUOTE_ERROR_STATUS, QuoteError } from "@/server/orders/service";
import { createPayLink } from "@/server/pay-links";
import { clientIp, rateLimit } from "@/server/rate-limit";

/**
 * POST /api/pay-links (C16): turn a bill into a link someone else pays. No wallet needed; a signed-in wallet is
 * remembered as the asker (it hears on Telegram when the link is paid).
 */

const body = z.object({
  serviceId: z.string().min(1),
  recipient: z.string().max(32).optional(),
  amountLocal: z.number().positive().max(10_000_000).optional(),
  planCode: z.string().max(64).optional(),
  meterType: z.enum(["prepaid", "postpaid"]).optional(),
  subscriptionType: z.enum(["renew", "change"]).optional(),
  quantity: z.number().int().min(1).max(12).optional(),
  contactPhone: z.string().max(20).optional(),
  note: z.string().max(200).optional(),
});

export async function POST(request: Request) {
  await connection();
  const limited = rateLimit(`pay-links:${clientIp(request)}`, PAY_LINK.perIpPerTenMinutes, 10 * 60_000);
  if (!limited.ok) {
    return Response.json({ error: { code: "rate_limited", message: "Too many links from here. Wait a few minutes" } }, { status: 429 });
  }
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: { code: "bad_request", message: "Check the details and try again" } }, { status: 400 });
  try {
    const link = await createPayLink(parsed.data, await sessionAddress());
    return Response.json(link, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    if (error instanceof QuoteError || error instanceof GuardError) {
      return Response.json({ error: { code: error.code, message: error.message } }, { status: QUOTE_ERROR_STATUS[error.code] ?? 400 });
    }
    console.error("[pay-links] unexpected error", error);
    return Response.json({ error: { code: "unexpected", message: "Something went wrong" } }, { status: 500 });
  }
}
