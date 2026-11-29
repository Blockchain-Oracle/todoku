import { randomBytes } from "node:crypto";

import { and, desc, eq, gt, inArray, isNotNull, notInArray, or, sql } from "drizzle-orm";
import { type Address, getAddress, zeroAddress } from "viem";

import { PAY_LINK, QUOTE } from "@/config/constants";
import { ngNetworkForPhone, serviceById } from "@/config/services";
import { encrypt, last4 } from "@/server/crypto/pii";
import { db } from "@/server/db/client";
import { orders, payLinks } from "@/server/db/schema";
import { identityFor } from "@/server/identity/qie-id";
import { CURRENCY_BY_COUNTRY, type QuoteLine, QuoteError, payLinkLine, prepareLine } from "@/server/orders/service";

/**
 * Pay-for-me: anyone, with or without a wallet, turns a bill into a link (`/p/<id>`) for someone else to pay.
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
  /** The link that replaced this one when the asker edited the bill. */
  replacedBy: string | null;
  /** The asker cancelled it before anyone paid (its status is then "expired"). */
  cancelled: boolean;
  /** An earlier payment was refunded, so the link is open again. */
  refundedBefore: boolean;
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
    // A bill paid through its own address names the person (its owner), not the inbox contract.
    .select({ id: orders.id, receiptSlug: orders.receiptSlug, status: orders.status, payer: sql<string>`coalesce(${orders.owner}, ${orders.payer})` })
    .from(orders)
    .where(and(eq(orders.payLinkId, id), isNotNull(orders.paidAt), notInArray(orders.status, NOT_PAID)))
    .orderBy(desc(orders.createdAt))
    .limit(1);

  const [refunded] = paid
    ? []
    : await db()
        .select({ id: orders.id })
        .from(orders)
        .where(and(eq(orders.payLinkId, id), isNotNull(orders.paidAt), inArray(orders.status, ["refunded", "reclaimed"])))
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
    replacedBy: link.replacedBy ?? null,
    cancelled: Boolean(link.cancelledAt) && !paid,
    refundedBefore: Boolean(refunded),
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

/**
 * The asker changed the bill before anyone paid (the in-chat card's Edit, S13b). The fresh link is made first, with the
 * same checks as any link; only then is the old one closed, under its row lock and only if nobody holds a price for
 * it or has a payment on the way (counting the grace a late payment still gets). If that fails, the fresh link is
 * closed instead and the old one stays exactly as it was.
 */
export async function replacePayLink(
  id: string,
  changes: { serviceId?: string; recipient?: string; amountLocal?: number; planCode?: string; note?: string | null },
): Promise<{ id: string; amountLocal: number }> {
  const base = await payLinkLine(id);
  const [link] = await db().select().from(payLinks).where(eq(payLinks.id, id)).limit(1);
  if (!link) throw new QuoteError("link_closed", "This pay link doesn’t exist");

  // A biller the person picked (MTN → Airtel, a ported number, another disco) wins over the number's network.
  const picked = changes.serviceId && changes.serviceId !== base.serviceId ? serviceById(changes.serviceId) : undefined;
  if (changes.serviceId && changes.serviceId !== base.serviceId) {
    const before = serviceById(base.serviceId);
    if (!picked || !before || picked.kind !== before.kind || picked.country !== before.country) {
      throw new QuoteError("bad_request", "Pick a biller of the same kind");
    }
    if (picked.planBased && !changes.planCode) throw new QuoteError("bad_request", `Pick a ${picked.name} plan`);
  }
  let serviceId = picked?.id ?? base.serviceId;
  const service = serviceById(serviceId);
  const recipient = changes.recipient?.replace(/\D/g, "") || base.recipient;
  if (!picked && service && changes.recipient && (service.kind === "airtime" || service.kind === "data") && service.country === "NG") {
    // A number on another network: airtime follows it; data plans belong to one network, so ask for a new plan.
    const network = ngNetworkForPhone(recipient ?? "");
    const current = serviceId.replace(/^ng-(airtime|data)-/, "");
    if (network && network !== current) {
      if (service.kind === "airtime") serviceId = `ng-airtime-${network}`;
      else throw new QuoteError("bad_request", `That number is on ${network.toUpperCase()}. Ask again for a ${network.toUpperCase()} plan.`);
    }
  }
  const line: QuoteLine & { note?: string } = {
    ...base,
    serviceId,
    recipient,
    // Phone bills text the number itself; keep any separate contact number the asker gave for meters and cards.
    contactPhone: service?.recipient === "phone" ? recipient : base.contactPhone,
    amountLocal: changes.amountLocal ?? base.amountLocal,
    planCode: changes.planCode ?? base.planCode,
    // Picking a new bouquet is a change, not a renewal.
    subscriptionType: service?.kind === "tv" && changes.planCode ? "change" : base.subscriptionType,
    note: changes.note === undefined ? (link.note ?? undefined) : (changes.note ?? undefined),
  };
  const fresh = await createPayLink(line, link.requester ? getAddress(link.requester) : null);

  try {
    await closeIfNobodyPaying(id, { replacedBy: fresh.id });
  } catch (error) {
    await db().update(payLinks).set({ expiresAt: new Date() }).where(eq(payLinks.id, fresh.id));
    throw error;
  }
  return fresh;
}

/**
 * Closes an open pay link under its row lock, only if nobody holds a price for it or has a payment on the way
 * (counting the grace a late payment still gets). Used by Edit (with the replacement) and Cancel.
 */
async function closeIfNobodyPaying(id: string, mark: { replacedBy: string } | { cancelledAt: Date }): Promise<void> {
  await db().transaction(async (tx) => {
    const [locked] = await tx.select({ expiresAt: payLinks.expiresAt }).from(payLinks).where(eq(payLinks.id, id)).for("update");
    if (!locked || locked.expiresAt.getTime() <= Date.now()) throw new QuoteError("link_closed", "This pay link has closed");
    const graceCutoff = new Date(Date.now() - QUOTE.expiryGraceSeconds * 1000);
    const [busy] = await tx
      .select({ id: orders.id })
      .from(orders)
      .where(
        and(
          eq(orders.payLinkId, id),
          or(
            and(eq(orders.status, "quoted"), gt(orders.quoteExpiresAt, graceCutoff)),
            notInArray(orders.status, ["quoted", "expired", "refunded", "reclaimed", "failed"]),
          ),
        ),
      )
      .limit(1);
    if (busy) throw new QuoteError("link_closed", "Someone is paying this right now. Wait for them to finish.");
    await tx.update(payLinks).set({ expiresAt: new Date(), ...mark }).where(eq(payLinks.id, id));
  });
}

/** The asker cancels a link nobody has paid (the in-chat card's Cancel, or asking the assistant): it can't be paid after. */
export async function cancelPayLink(id: string): Promise<void> {
  await payLinkLine(id); // still open and unpaid, with a clear reason if not
  await closeIfNobodyPaying(id, { cancelledAt: new Date() });
}
