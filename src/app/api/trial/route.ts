import { connection } from "next/server";
import { z } from "zod";

import { sessionAddress } from "@/server/auth/session";
import { GuardError, QUOTE_ERROR_STATUS, QuoteError } from "@/server/orders/service";
import { clientIp, rateLimit } from "@/server/rate-limit";
import { TrialError, startTrial, trialStatus } from "@/server/trial";

/**
 * GET /api/trial: is the free first bill open, and has this person used theirs?
 * POST /api/trial: send it (signed in; Todoku's welcome wallet pays the escrow, the person owns the order).
 */

export async function GET(): Promise<Response> {
  await connection();
  const owner = await sessionAddress();
  return Response.json({ trial: await trialStatus(owner) }, { headers: { "cache-control": "no-store" } });
}

const body = z.object({
  /** Live mode only: the person's own Nigerian number instead of the demo line. */
  recipient: z.string().max(20).optional(),
  /** A random id this device keeps, so one device gets one free bill. */
  deviceId: z.string().regex(/^[A-Za-z0-9_-]{8,64}$/).optional(),
});

const STATUS: Record<TrialError["code"], number> = { not_open: 503, used: 409, busy_today: 429, busy_ip: 429, bad_request: 400, paused: 503 };

export async function POST(request: Request): Promise<Response> {
  await connection();
  const owner = await sessionAddress();
  if (!owner) return Response.json({ error: { code: "signed_out", message: "Sign in to get your free bill" } }, { status: 401 });
  const limited = rateLimit(`trial:${clientIp(request)}`, 5, 60_000);
  if (!limited.ok) return Response.json({ error: { code: "rate_limited", message: "Wait a minute" } }, { status: 429 });
  const parsed = body.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) return Response.json({ error: { code: "bad_request", message: "Check the number" } }, { status: 400 });
  try {
    const { orderId } = await startTrial({
      owner,
      ip: clientIp(request),
      deviceId: parsed.data.deviceId ?? null,
      recipient: parsed.data.recipient,
    });
    return Response.json({ orderId });
  } catch (error) {
    if (error instanceof TrialError) return Response.json({ error: { code: error.code, message: error.message } }, { status: STATUS[error.code] });
    if (error instanceof QuoteError || error instanceof GuardError) {
      return Response.json({ error: { code: error.code, message: error.message } }, { status: QUOTE_ERROR_STATUS[error.code] ?? 400 });
    }
    console.error("[trial] unexpected error", error);
    return Response.json({ error: { code: "unexpected", message: "Something went wrong" } }, { status: 500 });
  }
}
