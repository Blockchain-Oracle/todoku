import { getAddress } from "viem";

import { clientEnv, serverEnv } from "@/config/env";
import { serviceById } from "@/config/services";
import { type BillCard, FINISHED_STAGES, formatCardMoney, recipientLabel, stageForOrder } from "@/mcp/bill-card";
import { shortAddress } from "@/lib/format";
import { orderDetail, orderTimeline, orderTitle, statusLabel } from "@/lib/order-copy";
import { payLinkLines } from "@/lib/pay-link-copy";
import { identityFor } from "@/server/identity/qie-id";
import type { OrderView } from "@/server/orders/view";
import type { PayLinkView } from "@/server/pay-links";

/**
 * Builds the bill card (`src/mcp/bill-card.ts`) for the agent tools from a pay link or an order, plus the short prose a
 * model and a text-only host read. Nothing secret goes in: no token, PIN or full number.
 */

const appUrl = () => clientEnv.NEXT_PUBLIC_APP_URL.replace(/\/$/, "");
const logoUrl = (logo: string | null) => (logo ? `${appUrl()}/logos/${logo}` : null);
const recipientKind = (serviceId: string) => serviceById(serviceId)?.recipient ?? "phone";

function serviceCard(service: { id: string; kind: string; name: string; logo: string | null }): BillCard["service"] {
  const entry = serviceById(service.id);
  return {
    id: service.id,
    name: service.name,
    kind: service.kind,
    logoUrl: logoUrl(service.logo),
    recipientKind: entry?.recipient ?? "phone",
    choosesPlan: entry?.planBased ?? false,
    minNaira: entry?.minLocal ?? null,
  };
}

async function payerName(payer: string): Promise<string> {
  const identity = await identityFor(getAddress(payer)).catch(() => null);
  return identity?.qieName ?? shortAddress(payer);
}

function hoursLeft(iso: string): string {
  const hours = Math.max(0, Math.round((new Date(iso).getTime() - Date.now()) / 3_600_000));
  return hours >= 1 ? `${hours} h` : "under an hour";
}

/** A pay link: open (QR and Open to pay), paid (the order's progress) or expired. */
export function cardFromPayLink(view: PayLinkView): BillCard {
  const base = {
    kind: "bill_card" as const,
    service: serviceCard(view.service),
    recipient: recipientLabel(recipientKind(view.service.id), view.recipientLast4),
    holder: view.holderMasked,
    plan: view.planName,
    amountNaira: view.amountLocal,
    currency: view.currency,
    note: view.note,
    payUrl: `${appUrl()}/p/${view.id}`,
    payLinkId: view.id,
    expiresAt: view.expiresAt,
    testMode: serverEnv().VTPASS_ENV === "sandbox",
    ...payLinkLines(view),
    logo: view.service.logo,
  };
  if (view.payment) {
    const stage = stageForOrder(view.payment.status);
    return {
      ...base,
      stage,
      status: statusLabel(view.payment.status as OrderView["status"]).label,
      detail: `Paid by ${view.payment.payerName ?? shortAddress(view.payment.payer)}`,
      orderId: view.payment.orderId,
      receiptUrl: `${appUrl()}/r/${view.payment.receiptSlug}`,
      finished: FINISHED_STAGES.has(stage),
    };
  }
  if (view.cancelled) {
    return { ...base, stage: "cancelled", status: "Cancelled", detail: "Nobody can pay it now", orderId: null, receiptUrl: null, finished: true };
  }
  if (view.status === "expired") {
    const detail = view.replacedBy ? "Replaced by an edited link" : "Ask for a new one";
    return { ...base, stage: "expired", status: view.replacedBy ? "Link replaced" : "Link expired", detail, orderId: null, receiptUrl: null, finished: true };
  }
  return {
    ...base,
    stage: "pay",
    status: "Waiting for payment",
    detail: view.refundedBefore ? "A payment was refunded, so it can be paid again" : `Open for ${hoursLeft(view.expiresAt)}`,
    orderId: null,
    receiptUrl: null,
    finished: false,
  };
}

/** An order (a wallet quote, or any order by id). */
export async function cardFromOrder(view: OrderView): Promise<BillCard> {
  const stage = stageForOrder(view.status);
  const paid = Boolean(view.paidAt);
  const label = stage === "wallet" ? "Waiting for the wallet to sign" : statusLabel(view.status).label;
  return {
    kind: "bill_card",
    stage,
    status: label,
    detail: paid ? `Paid by ${await payerName(view.payer)}` : stage === "wallet" ? `Price holds until ${new Date(view.quoteExpiresAt).toISOString().slice(11, 16)} UTC` : null,
    service: serviceCard(view.service),
    recipient: recipientLabel(recipientKind(view.service.id), view.recipientLast4),
    holder: view.holderMasked,
    plan: view.planName,
    amountNaira: view.amountLocal,
    currency: view.currency,
    note: null,
    payUrl: null,
    payLinkId: null,
    orderId: view.id,
    expiresAt: stage === "wallet" ? view.quoteExpiresAt : null,
    receiptUrl: paid ? `${appUrl()}/r/${view.receiptSlug}` : null,
    finished: FINISHED_STAGES.has(stage),
    testMode: view.testMode || serverEnv().VTPASS_ENV === "sandbox",
    title: view.holderMasked ?? (view.recipientLast4 ? `•••• ${view.recipientLast4}` : view.service.name),
    subtitle: [orderTitle(view), orderDetail(view), view.holderMasked && view.recipientLast4 ? `•••• ${view.recipientLast4}` : null].filter(Boolean).join(" · "),
    logo: view.service.logo,
    timeline: orderTimeline(view),
  };
}

/** The same card in a few plain lines, for the model and for hosts that don't draw cards. */
export function cardText(card: BillCard): string {
  const what = [card.service.name, card.plan, card.recipient].filter(Boolean).join(", ");
  const lines = [`${what}: ${formatCardMoney(card.amountNaira, card.currency)}. ${card.status}${card.detail ? ` (${card.detail})` : ""}.`];
  if (card.testMode) lines.push("Test bills: delivered by VTpass's test system until live access opens; the QIE and the escrow are real, on QIE mainnet.");
  if (card.stage === "pay" && card.payUrl) {
    lines.push(`Pay link: ${card.payUrl}`);
    lines.push("The person pays it with QIE in their own wallet: right in the Todoku card (Pay, which connects their phone wallet by QR, or Send QIE to the bill's own address), or by opening the link.");
  }
  if (card.receiptUrl && card.stage !== "wallet") lines.push(`Receipt: ${card.receiptUrl}`);
  return lines.join("\n");
}
