import { connection } from "next/server";
import { z } from "zod";

import { BILLS } from "@/config/constants";
import { serviceById } from "@/config/services";
import { isCompleteRecipient, onlyDigits } from "@/lib/bills";
import { sessionAddress } from "@/server/auth/session";
import { maskName } from "@/server/crypto/pii";
import { verifyRecipient } from "@/server/providers/vtpass/catalog";
import { isVtpassConfigured } from "@/server/providers/vtpass/client";
import { clientIp, rateLimit } from "@/server/rate-limit";

/**
 * POST /api/verify {service, number, type?}: who a meter, smartcard or JAMB profile belongs to, before paying
 * (C2, add-on 1). A POST so meter numbers never sit in URLs or proxy logs. `type` is the meter type for
 * electricity and the PIN type for JAMB.
 *
 * A name lookup must not become a directory: signed-out visitors get the name masked ("Adebayo O.") and no address,
 * limited per visitor; a wallet signed in with SIWE sees the full name and address, limited per wallet.
 */

const body = z.object({
  service: z.string().min(1).max(64),
  number: z.string().min(1).max(32),
  type: z.string().max(32).optional(),
});

export async function POST(request: Request): Promise<Response> {
  await connection();
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "bad_request" }, { status: 400 });

  const service = serviceById(parsed.data.service);
  if (!service || !service.verifiable) return Response.json({ error: "unknown_service" }, { status: 404 });
  const number = onlyDigits(parsed.data.number);
  const type =
    service.kind === "electricity"
      ? parsed.data.type === "postpaid"
        ? "postpaid"
        : "prepaid"
      : service.recipient === "jamb_profile"
        ? parsed.data.type
        : undefined;
  const meterType = service.kind === "electricity" ? (type as "prepaid" | "postpaid") : undefined;
  if (!isCompleteRecipient(service, number, meterType)) return Response.json({ error: "bad_request" }, { status: 400 });

  const wallet = await sessionAddress();
  const limited = rateLimit(
    wallet ? `verify:wallet:${wallet.toLowerCase()}` : `verify:ip:${clientIp(request)}`,
    BILLS.verifyPerMinute,
    60_000,
  );
  if (!limited.ok) {
    return Response.json(
      { problem: "rate_limited" },
      { status: 429, headers: { "retry-after": String(limited.retryAfterSeconds) } },
    );
  }

  // No provider account on this deployment yet (production before VTpass live): say so, don't blame the biller.
  if (!isVtpassConfigured()) return Response.json({ problem: "not_open" }, { status: 503 });

  try {
    const result = await verifyRecipient(service.providerServiceId, number, type);
    const shown = wallet
      ? { ...result, masked: false }
      : { ...result, holderName: maskName(result.holderName), address: null, masked: true };
    return Response.json(shown, { headers: { "cache-control": "no-store, private" } });
  } catch {
    // No provider keys (local development) or an unexpected failure: the screen offers a retry.
    return Response.json({ problem: "provider_unavailable" }, { status: 503 });
  }
}
