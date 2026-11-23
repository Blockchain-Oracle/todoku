import { connection } from "next/server";
import { z } from "zod";

import { BILLS } from "@/config/constants";
import { GuardError, QuoteError, createQuote } from "@/server/orders/service";
import { clientIp, rateLimit } from "@/server/rate-limit";

/**
 * POST /api/quotes: price and sign one order. The client then pays it with `payWithQIE` / `payWithQUSDC`
 * and posts the transaction hash to /api/orders/[id]/tx.
 */

const body = z.object({
  payer: z.string().regex(/^0x[0-9a-fA-F]{40}$/),
  serviceId: z.string().min(1).optional(),
  recipient: z.string().max(32).optional(),
  amountLocal: z.number().positive().max(10_000_000).optional(),
  planCode: z.string().max(64).optional(),
  meterType: z.enum(["prepaid", "postpaid"]).optional(),
  subscriptionType: z.enum(["renew", "change"]).optional(),
  quantity: z.number().int().min(1).max(12).optional(),
  contactPhone: z.string().max(20).optional(),
  asset: z.enum(["QIE", "QUSDC"]),
  confirmRepeat: z.boolean().optional(),
  /** Try it from anywhere (C22): gift to the server's demo line; serviceId and recipient are ignored. */
  demoLine: z.boolean().optional(),
  /** The invite link the payer arrived with (C21). */
  ref: z.string().max(64).optional(),
});

const STATUS: Record<string, number> = {
  bad_request: 400,
  unknown_service: 404,
  recipient_not_found: 422,
  cannot_vend: 422,
  below_minimum: 422,
  over_order_cap: 422,
  over_daily_cap: 422,
  possible_duplicate: 409,
  in_flight: 409,
  paused: 503,
  float_low: 503,
  provider_unavailable: 503,
  rate_unavailable: 503,
  price_unavailable: 503,
  not_configured: 503,
};

export async function POST(request: Request): Promise<Response> {
  await connection();
  const limited = rateLimit(`quotes:${clientIp(request)}`, BILLS.quotesPerMinute, 60_000);
  if (!limited.ok) {
    return Response.json(
      { error: { code: "rate_limited", message: "Too many tries. Wait a minute" } },
      { status: 429, headers: { "retry-after": String(limited.retryAfterSeconds) } },
    );
  }
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ error: { code: "bad_request", message: "Check the details and try again" } }, { status: 400 });
  }
  try {
    const { demoLine, ...rest } = parsed.data;
    if (!demoLine && !rest.serviceId) {
      return Response.json({ error: { code: "bad_request", message: "Choose a service" } }, { status: 400 });
    }
    const quote = await createQuote({ ...rest, serviceId: rest.serviceId ?? "", surface: demoLine ? "demo_line" : "web" });
    // The server's clock rides along, so the countdown is right even when the phone's clock is off.
    return Response.json({ quote, serverNow: Math.floor(Date.now() / 1000) });
  } catch (error) {
    if (error instanceof QuoteError || error instanceof GuardError) {
      return Response.json(
        { error: { code: error.code, message: error.message } },
        { status: STATUS[error.code] ?? 400 },
      );
    }
    console.error("[quotes] unexpected error", error);
    return Response.json({ error: { code: "unexpected", message: "Something went wrong" } }, { status: 500 });
  }
}
