import { connection } from "next/server";
import { z } from "zod";

import { BILLS } from "@/config/constants";
import { GuardError, QUOTE_ERROR_STATUS, QuoteError, createQuote } from "@/server/orders/service";
import { sessionAddress } from "@/server/auth/session";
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
  /** Paying someone's pay-for-me link (C16): the bill comes from the link; serviceId and recipient are ignored. */
  payLink: z.string().regex(/^[A-Za-z0-9_-]{8,32}$/).optional(),
  /** The invite link the payer arrived with (C21). */
  ref: z.string().max(64).optional(),
  /** The storefront the payer came through (C10). */
  shop: z.string().max(64).optional(),
  /** An agent's sale at the agent price, with the agent's own note of who it is for (C10). */
  sale: z.boolean().optional(),
  customerLabel: z.string().max(80).optional(),
});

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
    const { demoLine, payLink, sale, ...rest } = parsed.data;
    // The agent price is for the agent's own signed-in wallet: nobody else can book quotes in a shop's name.
    if (sale) {
      const wallet = await sessionAddress();
      if (!wallet || wallet.toLowerCase() !== rest.payer.toLowerCase()) {
        return Response.json(
          { error: { code: "signed_out", message: "Sign in with your shop’s wallet to sell" } },
          { status: 401 },
        );
      }
    }
    if (!demoLine && !payLink && !rest.serviceId) {
      return Response.json({ error: { code: "bad_request", message: "Choose a service" } }, { status: 400 });
    }
    const quote = await createQuote({
      ...rest,
      serviceId: rest.serviceId ?? "",
      surface: demoLine ? "demo_line" : payLink ? "pay_link" : sale ? "agent" : "web",
      payLinkId: payLink,
    });
    // The server's clock rides along, so the countdown is right even when the phone's clock is off.
    return Response.json({ quote, serverNow: Math.floor(Date.now() / 1000) });
  } catch (error) {
    if (error instanceof QuoteError || error instanceof GuardError) {
      return Response.json(
        { error: { code: error.code, message: error.message } },
        { status: QUOTE_ERROR_STATUS[error.code] ?? 400 },
      );
    }
    console.error("[quotes] unexpected error", error);
    return Response.json({ error: { code: "unexpected", message: "Something went wrong" } }, { status: 500 });
  }
}
