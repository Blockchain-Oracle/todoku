import { connection } from "next/server";
import { z } from "zod";

import { INBOX } from "@/config/constants";
import { InboxError, openInbox } from "@/server/inbox";
import { GuardError, QUOTE_ERROR_STATUS, QuoteError } from "@/server/orders/service";
import { clientIp, rateLimit } from "@/server/rate-limit";

/**
 * POST /api/inbox: a bill's own address (S4). Send QIE there from any wallet or an exchange and the bill is paid;
 * the price holds for 30 minutes; anything that can't pay it goes back to `refundTo`. No wallet connection needed.
 */

const address = z.string().regex(/^0x[0-9a-fA-F]{40}$/);
const body = z.object({
  refundTo: address,
  serviceId: z.string().min(1).optional(),
  recipient: z.string().max(32).optional(),
  amountLocal: z.number().positive().max(10_000_000).optional(),
  planCode: z.string().max(64).optional(),
  meterType: z.enum(["prepaid", "postpaid"]).optional(),
  subscriptionType: z.enum(["renew", "change"]).optional(),
  quantity: z.number().int().min(1).max(12).optional(),
  contactPhone: z.string().max(20).optional(),
  confirmRepeat: z.boolean().optional(),
  /** Paying someone's pay-for-me link: the bill comes from the link. */
  payLink: z.string().regex(/^[A-Za-z0-9_-]{8,32}$/).optional(),
  ref: z.string().max(64).optional(),
  shop: z.string().max(64).optional(),
});

export async function POST(request: Request): Promise<Response> {
  await connection();
  const limited = rateLimit(`inbox:${clientIp(request)}`, INBOX.perIpPerTenMinutes, 10 * 60_000);
  if (!limited.ok) {
    return Response.json(
      { error: { code: "rate_limited", message: "Too many addresses. Wait a few minutes" } },
      { status: 429, headers: { "retry-after": String(limited.retryAfterSeconds) } },
    );
  }
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ error: { code: "bad_request", message: "Check the details and try again" } }, { status: 400 });
  }
  const { refundTo, payLink, ...rest } = parsed.data;
  if (!payLink && !rest.serviceId) {
    return Response.json({ error: { code: "bad_request", message: "Choose a service" } }, { status: 400 });
  }
  try {
    const inbox = await openInbox(
      { ...rest, serviceId: rest.serviceId ?? "", surface: payLink ? "pay_link" : "web", payLinkId: payLink },
      refundTo,
    );
    return Response.json({ inbox });
  } catch (error) {
    if (error instanceof InboxError) {
      return Response.json({ error: { code: error.code, message: error.message } }, { status: error.code === "not_configured" ? 503 : 400 });
    }
    if (error instanceof QuoteError || error instanceof GuardError) {
      return Response.json({ error: { code: error.code, message: error.message } }, { status: QUOTE_ERROR_STATUS[error.code] ?? 400 });
    }
    console.error("[inbox] unexpected error", error);
    return Response.json({ error: { code: "unexpected", message: "Something went wrong" } }, { status: 500 });
  }
}
