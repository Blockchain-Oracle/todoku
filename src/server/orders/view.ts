import { asc, desc, eq } from "drizzle-orm";
import { type Address, getAddress } from "viem";

import { explorerTxUrl } from "@/config/chain";
import { serviceById } from "@/config/services";
import { todokuEscrowAbi as escrowAbi } from "@/lib/abi/escrow";
import { publicClient } from "@/server/chain/client";
import { activeNetwork } from "@/server/chain/network";
import { db } from "@/server/db/client";
import { agents, deliveries, orderEvents } from "@/server/db/schema";
import type { DeliveryDetails } from "@/server/providers/vtpass/outcome";
import { cashbackForOrder } from "@/server/rewards";

import { ESCROWED_STATUSES, type OrderStatus, TERMINAL_STATUSES } from "./machine";
import type { OrderRow } from "./transition";

/**
 * What the order page and its 2-second poll see. Never the recipient in full, never the token or PIN
 * (bearer secrets: only the signed-in payer reads them, through /api/orders/[id]/secret).
 */

const reclaimDelays = new Map<string, number>();

async function reclaimDelaySeconds(escrow: Address): Promise<number | null> {
  const cached = reclaimDelays.get(escrow);
  if (cached !== undefined) return cached;
  try {
    const delay = await publicClient().readContract({ address: escrow, abi: escrowAbi, functionName: "RECLAIM_DELAY" });
    reclaimDelays.set(escrow, Number(delay));
    return Number(delay);
  } catch {
    return null;
  }
}

export interface OrderView {
  id: string;
  receiptSlug: string;
  status: OrderStatus;
  terminal: boolean;
  service: { id: string; kind: string; name: string; logo: string | null };
  /** What the escrow knows the order by, and the wallet that paid: the reclaim button needs both. */
  chainOrderId: string;
  escrow: string;
  payer: string;
  /** Who the order belongs to when someone else paid it (a bill address, a free first bill); else null (the payer). */
  owner: string | null;
  /** A gift to the Todoku demo line: no recipient to show, save or buy again. */
  demoLine: boolean;
  /** Delivered by VTpass's test system (Test mode at quote time). */
  testMode: boolean;
  recipientLast4: string;
  holderMasked: string | null;
  planName: string | null;
  amountLocal: number;
  currency: string;
  amountQusdc: string;
  asset: string | null;
  qieSpentWei: string | null;
  quoteExpiresAt: string;
  paidAt: string | null;
  deliveredAt: string | null;
  settledAt: string | null;
  /** When the payer may take the money back themselves, while the escrow still holds it. */
  reclaimableAt: string | null;
  failureReason: string | null;
  /** A token or PINs are waiting for the payer (fetched separately, signed in: /api/orders/[id]/secret). */
  hasToken: boolean;
  units: string | null;
  /** Electricity: prepaid or postpaid. */
  meterType: string | null;
  /** TV: renew or change; with `quantity` months for a change. */
  subscriptionType: string | null;
  /** Months of a bouquet, or number of exam PINs. */
  quantity: number | null;
  /** Receipt details from the DisCo (units, debt taken, tariff); never the token. */
  details: DeliveryDetails | null;
  /** The payer's QIE back on this order, once the order is released. */
  cashback: Awaited<ReturnType<typeof cashbackForOrder>>;
  /**
   * An agent's sale: the shop on the receipt (public, like its storefront). The agent's margin, the bulk sale
   * and the customer note are private: the paying agent reads them through /api/agent/receipts.
   */
  sale: { shopName: string; area: string; handle: string } | null;
  /** Placed through a shop's storefront link. */
  viaShop: { shopName: string; handle: string } | null;
  /** A drop claim: the payer is the drop's funder; the receipt reads as a gift from that drop. */
  drop: { id: string; title: string } | null;
  /** Paid with QUSDC borrowed on QIELend against the payer's QIE: what was borrowed and its transaction. */
  loan: { amountQusdc: string; txUrl: string } | null;
  tx: { pay: string | null; settle: string | null };
  events: { status: string; at: string }[];
}

export async function orderView(order: OrderRow): Promise<OrderView> {
  const shopWallet = order.agentId ?? order.viaShop;
  const [events, [delivery], cashback, [shop]] = await Promise.all([
    db()
      .select({ status: orderEvents.toStatus, at: orderEvents.at })
      .from(orderEvents)
      .where(eq(orderEvents.orderId, order.id))
      .orderBy(asc(orderEvents.at), asc(orderEvents.id)),
    // The newest attempt carries the outcome (earlier ones were refused as duplicates and bought nothing).
    db().select().from(deliveries).where(eq(deliveries.orderId, order.id)).orderBy(desc(deliveries.createdAt)).limit(1),
    order.status === "released" || order.status === "reversed" ? cashbackForOrder(order.id, order.payer) : Promise.resolve(null),
    shopWallet
      ? db()
          .select({ shopName: agents.shopName, area: agents.area, handle: agents.handle })
          .from(agents)
          .where(eq(agents.wallet, shopWallet))
          .limit(1)
      : Promise.resolve([]),
  ]);

  const status = order.status as OrderStatus;
  const network = activeNetwork();
  let reclaimableAt: string | null = null;
  if (order.paidAt && ESCROWED_STATUSES.has(status)) {
    const delay = await reclaimDelaySeconds(getAddress(order.escrowAddress));
    if (delay !== null) reclaimableAt = new Date(order.paidAt.getTime() + delay * 1000).toISOString();
  }
  const service = serviceById(order.serviceId);

  return {
    id: order.id,
    receiptSlug: order.receiptSlug,
    status,
    terminal: TERMINAL_STATUSES.has(status),
    service: {
      id: order.serviceId,
      kind: order.kind,
      name: service?.name ?? order.serviceId,
      logo: service?.logo ?? null,
    },
    chainOrderId: order.chainOrderId,
    escrow: getAddress(order.escrowAddress),
    payer: getAddress(order.payer),
    owner: order.owner ? getAddress(order.owner) : null,
    demoLine: order.surface === "demo_line",
    /** Delivered by VTpass's test system (recorded at quote time; stays true after the switch to live). */
    testMode: Boolean((order.terms as { testMode?: boolean } | null)?.testMode),
    recipientLast4: order.recipientLast4,
    holderMasked: order.holderMasked,
    planName: order.variationName,
    amountLocal: Number(order.amountLocal),
    currency: order.currency,
    amountQusdc: order.amountQusdc.toString(),
    asset: order.asset,
    qieSpentWei: order.qieSpentWei,
    quoteExpiresAt: order.quoteExpiresAt.toISOString(),
    paidAt: order.paidAt?.toISOString() ?? null,
    deliveredAt: order.deliveredAt?.toISOString() ?? null,
    settledAt: order.settledAt?.toISOString() ?? null,
    reclaimableAt,
    failureReason: order.failureReason,
    hasToken: Boolean(delivery?.secretEnc),
    units: delivery?.units ?? null,
    meterType: order.meterType,
    subscriptionType: order.subscriptionType,
    quantity: order.quantity,
    details: (delivery?.details as DeliveryDetails | null) ?? null,
    cashback,
    sale: order.agentId && shop ? shop : null,
    viaShop: !order.agentId && order.viaShop && shop ? { shopName: shop.shopName, handle: shop.handle } : null,
    drop: order.dropId ? { id: order.dropId, title: (order.terms as { drop?: { title?: string } }).drop?.title ?? "A drop" } : null,
    loan:
      order.loanTxHash && order.loanAmountQusdc !== null
        ? { amountQusdc: order.loanAmountQusdc.toString(), txUrl: explorerTxUrl(network, order.loanTxHash) }
        : null,
    tx: {
      pay: order.payTxHash ? explorerTxUrl(network, order.payTxHash) : null,
      settle: order.settledTxHash ? explorerTxUrl(network, order.settledTxHash) : null,
    },
    events: events.map((e) => ({ status: e.status, at: e.at.toISOString() })),
  };
}
