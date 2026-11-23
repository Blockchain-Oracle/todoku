import { and, count, desc, eq } from "drizzle-orm";

import { BENEFICIARIES } from "@/config/constants";
import { type ServiceEntry, serviceById } from "@/config/services";
import { decrypt } from "@/server/crypto/pii";
import { db } from "@/server/db/client";
import { beneficiaries, orders } from "@/server/db/schema";

/**
 * Saved recipients (C7). A recipient is saved from a finished order (the server already holds it, encrypted), so
 * the number never travels back up from the browser. Only the signed-in owner lists them, and the list carries
 * the full number because it pre-fills that owner's next payment.
 */

export class BeneficiaryError extends Error {
  constructor(
    readonly code: "not_found" | "forbidden" | "too_many" | "bad_request",
    message: string,
  ) {
    super(message);
  }
}

const STATUS = { not_found: 404, forbidden: 403, too_many: 409, bad_request: 400 } as const;

/** The JSON error response for a route handler. */
export function beneficiaryFailure(error: unknown): Response {
  if (error instanceof BeneficiaryError) {
    return Response.json({ error: { code: error.code, message: error.message } }, { status: STATUS[error.code] });
  }
  console.error("[beneficiaries]", error);
  return Response.json({ error: { code: "unexpected", message: "Something went wrong" } }, { status: 500 });
}

export type RecipientKind = "phone" | "meter" | "smartcard";

export interface Beneficiary {
  id: string;
  kind: RecipientKind;
  label: string;
  recipient: string;
  last4: string;
  holderMasked: string | null;
  meterType: string | null;
  service: { id: string; kind: string; name: string; shortName: string; logo: string | null };
  lastUsedAt: string;
}

function recipientKind(service: ServiceEntry): RecipientKind | null {
  if (service.recipient === "phone" || service.recipient === "meter" || service.recipient === "smartcard") {
    return service.recipient;
  }
  return null;
}

/** The holder's masked name when we know it, else "MTN line" / "IKEDC meter" (the last digits show beside it). */
function defaultLabel(service: ServiceEntry, holderMasked: string | null, kind: RecipientKind): string {
  if (holderMasked) return holderMasked;
  return `${service.shortName} ${kind === "phone" ? "line" : kind === "meter" ? "meter" : "card"}`;
}

type Row = typeof beneficiaries.$inferSelect;

function toBeneficiary(row: Row): Beneficiary | null {
  const service = serviceById(row.serviceId);
  if (!service) return null;
  return {
    id: row.id,
    kind: row.kind as RecipientKind,
    label: row.label,
    recipient: decrypt(row.recipientEnc),
    last4: row.recipientLast4,
    holderMasked: row.holderMasked,
    meterType: row.meterType,
    service: { id: service.id, kind: service.kind, name: service.name, shortName: service.shortName, logo: service.logo },
    lastUsedAt: row.lastUsedAt.toISOString(),
  };
}

export async function listBeneficiaries(wallet: string): Promise<Beneficiary[]> {
  const rows = await db()
    .select()
    .from(beneficiaries)
    .where(eq(beneficiaries.wallet, wallet.toLowerCase()))
    .orderBy(desc(beneficiaries.lastUsedAt))
    .limit(BENEFICIARIES.maxPerWallet);
  return rows.map(toBeneficiary).filter((b): b is Beneficiary => b !== null);
}

async function ownOrder(orderId: string, wallet: string) {
  const [order] = await db().select().from(orders).where(eq(orders.id, orderId)).limit(1);
  if (!order) throw new BeneficiaryError("not_found", "Order not found");
  if (order.payer !== wallet.toLowerCase()) throw new BeneficiaryError("forbidden", "Only the wallet that paid can do this");
  // A drop's funder is the payer of every claim, but the numbers belong to the claimers (C13).
  if (order.surface === "drop") throw new BeneficiaryError("forbidden", "Drop claims can't be saved or bought again");
  return order;
}

/** Saves (or refreshes) the recipient of one of the wallet's own orders. Demo-line gifts can't be saved. */
export async function saveFromOrder(input: { orderId: string; wallet: string; label?: string }): Promise<Beneficiary> {
  const order = await ownOrder(input.orderId, input.wallet);
  const service = serviceById(order.serviceId);
  const kind = service ? recipientKind(service) : null;
  if (!service || !kind || order.surface === "demo_line") {
    throw new BeneficiaryError("bad_request", "This recipient can't be saved");
  }
  const wallet = input.wallet.toLowerCase();
  const label = (input.label?.trim() || defaultLabel(service, order.holderMasked, kind)).slice(
    0,
    BENEFICIARIES.labelMax,
  );

  return db().transaction(async (tx) => {
    const [existing] = await tx
      .select({ id: beneficiaries.id })
      .from(beneficiaries)
      .where(and(eq(beneficiaries.wallet, wallet), eq(beneficiaries.kind, kind), eq(beneficiaries.recipientHash, order.recipientHash)))
      .limit(1);
    if (!existing) {
      const [{ n }] = await tx.select({ n: count() }).from(beneficiaries).where(eq(beneficiaries.wallet, wallet));
      if (n >= BENEFICIARIES.maxPerWallet) {
        throw new BeneficiaryError("too_many", `You can save up to ${BENEFICIARIES.maxPerWallet}. Remove one first.`);
      }
    }
    const [row] = await tx
      .insert(beneficiaries)
      .values({
        wallet,
        kind,
        serviceId: service.id,
        meterType: order.meterType,
        recipientEnc: order.recipientEnc,
        recipientHash: order.recipientHash,
        recipientLast4: order.recipientLast4,
        label,
        holderMasked: order.holderMasked,
      })
      .onConflictDoUpdate({
        target: [beneficiaries.wallet, beneficiaries.kind, beneficiaries.recipientHash],
        set: { serviceId: service.id, meterType: order.meterType, label, holderMasked: order.holderMasked, lastUsedAt: new Date() },
      })
      .returning();
    const saved = toBeneficiary(row);
    if (!saved) throw new BeneficiaryError("bad_request", "This recipient can't be saved");
    return saved;
  });
}

export async function removeBeneficiary(id: string, wallet: string): Promise<void> {
  const deleted = await db()
    .delete(beneficiaries)
    .where(and(eq(beneficiaries.id, id), eq(beneficiaries.wallet, wallet.toLowerCase())))
    .returning({ id: beneficiaries.id });
  if (!deleted.length) throw new BeneficiaryError("not_found", "Not found");
}

/** Whether this order's recipient is already saved (the order page shows "Saved" instead of "Save"). */
export async function isSaved(orderId: string, wallet: string): Promise<boolean> {
  const order = await ownOrder(orderId, wallet);
  const service = serviceById(order.serviceId);
  const kind = service ? recipientKind(service) : null;
  if (!kind) return false;
  const [row] = await db()
    .select({ id: beneficiaries.id })
    .from(beneficiaries)
    .where(
      and(
        eq(beneficiaries.wallet, wallet.toLowerCase()),
        eq(beneficiaries.kind, kind),
        eq(beneficiaries.recipientHash, order.recipientHash),
      ),
    )
    .limit(1);
  return Boolean(row);
}

export interface Prefill {
  serviceId: string;
  kind: string;
  recipient: string;
  meterType: string | null;
  /** The phone the last order's SMS went to ("Buy again" only; saved recipients don't keep it). */
  contactPhone: string | null;
}

/** "Buy again" from an order, or a tap on a saved recipient: what the pay screen starts with. */
export async function prefillFor(source: { orderId?: string; beneficiaryId?: string }, wallet: string): Promise<Prefill> {
  if (source.orderId) {
    const order = await ownOrder(source.orderId, wallet);
    if (order.surface === "demo_line") throw new BeneficiaryError("bad_request", "Gifts to the demo line start fresh");
    return {
      serviceId: order.serviceId,
      kind: order.kind,
      // Exam PINs without a recipient store "-".
      recipient: decrypt(order.recipientEnc).replace(/^-$/, ""),
      meterType: order.meterType,
      contactPhone: order.contactPhoneEnc ? decrypt(order.contactPhoneEnc) : null,
    };
  }
  if (source.beneficiaryId) {
    const [row] = await db()
      .select()
      .from(beneficiaries)
      .where(and(eq(beneficiaries.id, source.beneficiaryId), eq(beneficiaries.wallet, wallet.toLowerCase())))
      .limit(1);
    if (!row) throw new BeneficiaryError("not_found", "Saved recipient not found");
    await db().update(beneficiaries).set({ lastUsedAt: new Date() }).where(eq(beneficiaries.id, row.id));
    const service = serviceById(row.serviceId);
    return {
      serviceId: row.serviceId,
      kind: service?.kind ?? "airtime",
      recipient: decrypt(row.recipientEnc),
      meterType: row.meterType,
      contactPhone: null,
    };
  }
  throw new BeneficiaryError("bad_request", "Nothing to start from");
}
