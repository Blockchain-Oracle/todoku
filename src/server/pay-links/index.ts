import { randomBytes } from "node:crypto";

import { and, desc, eq, isNotNull, notInArray } from "drizzle-orm";
import { type Address, getAddress, zeroAddress } from "viem";

import { PAY_LINK } from "@/config/constants";
import { serviceById } from "@/config/services";
import { encrypt, last4 } from "@/server/crypto/pii";
import { db } from "@/server/db/client";
import { orders, payLinks } from "@/server/db/schema";
import { identityFor } from "@/server/identity/qie-id";
import { CURRENCY_BY_COUNTRY, type QuoteLine, QuoteError, prepareLine } from "@/server/orders/service";

/**
 * Pay-for-me (C16): anyone, with or without a wallet, turns a bill into a link (`/p/<id>`) for someone else to pay.
 * The bill is checked exactly as a payment would be (number, plan, minimum, the holder's name with the provider) when
 * the link is made, and again when it's paid. The link shows the verified name and the number's last digits only.
 */

export interface PayLinkView {
  id: string;
  service: { id: string; kind: string; name: string; shortName: string; logo: string | null };
  recipientLast4: string;
  holderMasked: string | null;
  planName: string | null;
  amountLocal: number;
  currency: string;
  note: string | null;
  /** The asker's `.qie` name, when they made the link with a wallet that has one. */
  requesterName: string | null;
  requester: string | null;
  expiresAt: string;
  status: "open" | "paid" | "expired";
  /** The payment that settled it (its receipt is public). */
  payment: { orderId: string; receiptSlug: string; status: string; payer: string; payerName: string | null } | null;
}

/** Orders that don't count as the link being paid (not paid yet, or the money went back). */
const NOT_PAID = ["quoted", "awaiting_payment", "expired", "refunded", "reclaimed"];

export async function createPayLink(
  line: QuoteLine & { note?: string },
  requester: Address | null,
): Promise<{ id: string; amountLocal: number }> {
  // The same checks a payment runs, without a payer yet.
  const prepared = await prepareLine({ ...line, confirmRepeat: true }, { surface: "pay_link", asset: "QIE", payer: zeroAddress });
  const note = (line.note ?? "").replace(/\s+/g, " ").trim().slice(0, PAY_LINK.noteMax) || null;
  const id = randomBytes(9).toString("base64url");
  await db()
    .insert(payLinks)
    .values({
      id,
      serviceId: prepared.service.id,
      kind: prepared.service.kind,
      recipientEnc: encrypt(prepared.recipient || "-"),
      recipientLast4: prepared.recipient ? last4(prepared.recipient) : "",
      contactPhoneEnc: encrypt(prepared.contactPhone),
      holderMasked: prepared.holderMasked,
      planCode: prepared.planCode,
      planName: prepared.planName,
      meterType: prepared.meterType,
      subscriptionType: prepared.service.kind === "tv" ? (prepared.renew ? "renew" : "change") : null,
      quantity: prepared.quantity,
      amountLocal: prepared.amountLocal.toFixed(2),
      currency: CURRENCY_BY_COUNTRY[prepared.service.country],
      note,
      requester: requester ? requester.toLowerCase() : null,
      expiresAt: new Date(Date.now() + PAY_LINK.ttlHours * 3_600_000),
    });
  return { id, amountLocal: prepared.amountLocal };
}

export async function payLinkView(id: string): Promise<PayLinkView | null> {
  const [link] = await db().select().from(payLinks).where(eq(payLinks.id, id)).limit(1);
  if (!link) return null;
  const service = serviceById(link.serviceId);
  if (!service) return null;

  const [paid] = await db()
    .select({ id: orders.id, receiptSlug: orders.receiptSlug, status: orders.status, payer: orders.payer })
    .from(orders)
    .where(and(eq(orders.payLinkId, id), isNotNull(orders.paidAt), notInArray(orders.status, NOT_PAID)))
    .orderBy(desc(orders.createdAt))
    .limit(1);

  const [requesterId, payerId] = await Promise.all([
    link.requester ? identityFor(getAddress(link.requester)).catch(() => null) : null,
    paid ? identityFor(getAddress(paid.payer)).catch(() => null) : null,
  ]);
  const expired = link.expiresAt.getTime() <= Date.now();

  return {
    id: link.id,
    service: { id: service.id, kind: service.kind, name: service.name, shortName: service.shortName, logo: service.logo ?? null },
    recipientLast4: link.recipientLast4,
    holderMasked: link.holderMasked,
    planName: link.planName,
    amountLocal: Number(link.amountLocal),
    currency: link.currency,
    note: link.note,
    requesterName: requesterId?.qieName ?? null,
    requester: link.requester ? getAddress(link.requester) : null,
    expiresAt: link.expiresAt.toISOString(),
    status: paid ? "paid" : expired ? "expired" : "open",
    payment: paid
      ? {
          orderId: paid.id,
          receiptSlug: paid.receiptSlug,
          status: paid.status,
          payer: getAddress(paid.payer),
          payerName: payerId?.qieName ?? null,
        }
      : null,
  };
}

export { QuoteError };
