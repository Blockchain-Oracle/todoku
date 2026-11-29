import { and, desc, eq, gte, inArray, or, sql } from "drizzle-orm";
import { type Address, erc20Abi, getAddress } from "viem";

import { DELIVERY, REFUND_REASON } from "@/config/constants";
import { serverEnv } from "@/config/env";
import { serviceById } from "@/config/services";
import { todokuEscrowAbi } from "@/lib/abi/escrow";
import { publicClient } from "@/server/chain/client";
import { operatorAddress } from "@/server/chain/operator";
import { db } from "@/server/db/client";
import { deliveries, killSwitches, orders, providerFloat, ticketMessages, tickets } from "@/server/db/schema";
import { enqueueOperator, enqueueRequery } from "@/server/jobs/queues";
import { reservedLocal } from "@/server/orders/guards";
import { transitionOrder } from "@/server/orders/transition";

/**
 * The operator console's data and actions: float, kill switches, the needs-review queue, late outcomes,
 * open support tickets and the money on chain. Every action writes an order event with the operator's wallet.
 */

/** Switches the console offers even before anyone has flipped them (keys the order service checks). */
export const KNOWN_SWITCHES = [
  { key: "global", label: "Everything (no new orders)" },
  { key: "vend_pause", label: "Sending to providers (orders stay held)" },
  { key: "provider:vtpass", label: "VTpass" },
  { key: "provider:fonbnk", label: "Fonbnk (airtime in Kenya and Ghana)" },
  { key: "kind:airtime", label: "Airtime" },
  { key: "kind:data", label: "Data" },
  { key: "kind:electricity", label: "Electricity" },
  { key: "kind:tv", label: "TV" },
  { key: "kind:exam", label: "Exam PINs" },
  { key: "asset:QIE", label: "Paying with QIE" },
  { key: "asset:QUSDC", label: "Paying with QUSDC" },
  { key: "surface:demo_line", label: "Gifts to the demo line" },
  { key: "surface:mcp", label: "AI agents (the MCP endpoint)" },
  { key: "surface:mcp_auth", label: "New AI app sign-ins" },
] as const;

export interface OpsOrderRow {
  id: string;
  status: string;
  service: string;
  amountLocal: number;
  recipientLast4: string;
  paidAt: string | null;
  updatedAt: string;
  failureReason: string | null;
  delivery: { requestId: string; attempts: number; lastCode: string | null; outcome: string | null } | null;
}

async function orderRows(where: ReturnType<typeof and>, limit = 50): Promise<OpsOrderRow[]> {
  const orderList = await db().select().from(orders).where(where).orderBy(desc(orders.updatedAt)).limit(limit);
  // The newest delivery attempt per order (after a 019 refusal an order has more than one).
  const latest = orderList.length
    ? await db()
        .selectDistinctOn([deliveries.orderId])
        .from(deliveries)
        .where(inArray(deliveries.orderId, orderList.map((o) => o.id)))
        .orderBy(deliveries.orderId, desc(deliveries.createdAt))
    : [];
  const byOrder = new Map(latest.map((d) => [d.orderId, d]));
  return orderList.map((order) => ({ order, delivery: byOrder.get(order.id) ?? null })).map(({ order, delivery }) => ({
    id: order.id,
    status: order.status,
    service: serviceById(order.serviceId)?.name ?? order.serviceId,
    amountLocal: Number(order.amountLocal),
    recipientLast4: order.recipientLast4,
    paidAt: order.paidAt?.toISOString() ?? null,
    updatedAt: order.updatedAt.toISOString(),
    failureReason: order.failureReason,
    delivery: delivery
      ? { requestId: delivery.requestId, attempts: delivery.attempts, lastCode: delivery.lastCode, outcome: delivery.outcome }
      : null,
  }));
}

async function chainBalances() {
  const env = serverEnv();
  const client = publicClient();
  const result: {
    escrow: { address: string; balanceMicro: string; liabilitiesMicro: string } | null;
    treasury: { address: string; qusdcMicro: string } | null;
    operator: { address: string; qieWei: string } | null;
  } = { escrow: null, treasury: null, operator: null };

  try {
    const op = operatorAddress();
    result.operator = { address: op, qieWei: (await client.getBalance({ address: op })).toString() };
  } catch {
    // No operator key configured here.
  }
  if (!env.ESCROW_ADDRESS) return result;
  const escrow = getAddress(env.ESCROW_ADDRESS);
  try {
    const [[balance, liabilities], treasury, qusdc] = await Promise.all([
      client.readContract({ address: escrow, abi: todokuEscrowAbi, functionName: "solvency" }),
      client.readContract({ address: escrow, abi: todokuEscrowAbi, functionName: "treasury" }),
      client.readContract({ address: escrow, abi: todokuEscrowAbi, functionName: "QUSDC" }),
    ]);
    result.escrow = { address: escrow, balanceMicro: balance.toString(), liabilitiesMicro: liabilities.toString() };
    const treasuryQusdc = await client.readContract({
      address: qusdc as Address,
      abi: erc20Abi,
      functionName: "balanceOf",
      args: [treasury as Address],
    });
    result.treasury = { address: treasury as string, qusdcMicro: treasuryQusdc.toString() };
  } catch {
    // RPC hiccup: the console shows what it has.
  }
  return result;
}

export async function opsOverview() {
  const since = new Date(Date.now() - DELIVERY.lateOutcomeAuditHours * 60 * 60 * 1000);
  const dayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);

  const [floats, switches, needsReview, late, openTickets, counts, balances] = await Promise.all([
    db().select().from(providerFloat),
    db().select().from(killSwitches),
    orderRows(and(inArray(orders.status, ["needs_review"]))),
    // A reversal stays on the list until the treasury refund is recorded; late deliveries age out after the audit window.
    orderRows(or(eq(orders.status, "reversed"), and(eq(orders.status, "delivered_after_refund"), gte(orders.updatedAt, since)))),
    db()
      .select({ ticket: tickets, order: orders })
      .from(tickets)
      .innerJoin(orders, eq(orders.id, tickets.orderId))
      .where(inArray(tickets.status, ["open", "answered"]))
      .orderBy(desc(tickets.updatedAt))
      .limit(50),
    db()
      .select({ status: orders.status, n: sql<number>`count(*)::int` })
      .from(orders)
      .where(and(gte(orders.createdAt, dayAgo), sql`${orders.status} not in ('quoted', 'expired')`))
      .groupBy(orders.status),
    chainBalances(),
  ]);

  const ticketIds = openTickets.map((t) => t.ticket.id);
  const messages = ticketIds.length
    ? await db().select().from(ticketMessages).where(inArray(ticketMessages.ticketId, ticketIds))
    : [];

  const floatRows = await Promise.all(
    floats.map(async (f) => ({
      provider: f.provider,
      balanceLocal: Number(f.balanceLocal),
      reservedLocal: await reservedLocal(f.provider),
      currency: f.currency,
      checkedAt: f.checkedAt.toISOString(),
    })),
  );

  const switchMap = new Map(switches.map((s) => [s.key, s]));
  const switchRows = [
    ...KNOWN_SWITCHES.map((k) => ({ key: k.key, label: k.label })),
    ...switches.filter((s) => !KNOWN_SWITCHES.some((k) => k.key === s.key)).map((s) => ({ key: s.key, label: s.key })),
  ].map(({ key, label }) => {
    const row = switchMap.get(key);
    return {
      key,
      label,
      enabled: row?.enabled ?? false,
      automatic: row?.automatic ?? false,
      reason: row?.reason ?? null,
      updatedAt: row?.updatedAt.toISOString() ?? null,
    };
  });

  return {
    at: new Date().toISOString(),
    float: floatRows,
    switches: switchRows,
    needsReview,
    late,
    tickets: openTickets.map(({ ticket, order }) => ({
      id: ticket.id,
      orderId: order.id,
      service: serviceById(order.serviceId)?.name ?? order.serviceId,
      amountLocal: Number(order.amountLocal),
      orderStatus: order.status,
      reason: ticket.reason,
      status: ticket.status,
      updatedAt: ticket.updatedAt.toISOString(),
      messages: messages
        .filter((m) => m.ticketId === ticket.id)
        .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
        .map((m) => ({ author: m.author, body: m.body, at: m.createdAt.toISOString() })),
    })),
    last24h: Object.fromEntries(counts.map((c) => [c.status, c.n])),
    balances,
  };
}

export type OpsOverview = Awaited<ReturnType<typeof opsOverview>>;

/**
 * Flip a kill switch. Payers read the reason under "Paused for a moment", so it never names the operator's wallet;
 * who flipped it goes to the server log instead.
 */
export async function setSwitch(key: string, enabled: boolean, reason: string | null, operator: string): Promise<void> {
  const text = enabled ? (reason ?? "Paused by the Todoku team") : null;
  await db()
    .insert(killSwitches)
    .values({ key, enabled, reason: text, automatic: false })
    .onConflictDoUpdate({
      target: killSwitches.key,
      set: { enabled, reason: text, automatic: false, updatedAt: new Date() },
    });
  console.info(`[ops] ${key} ${enabled ? "paused" : "running"} by ${operator}`);
}

export class OpsActionError extends Error {}

/** needs_review actions: ask the provider again, refund, or mark delivered with evidence. */
export async function orderAction(
  orderId: string,
  action: "requery" | "refund" | "mark_delivered" | "treasury_refunded",
  operator: string,
  evidence?: string,
): Promise<void> {
  if (action === "treasury_refunded") {
    // After a release the escrow can't refund (TodokuEscrow.sol release → Released): the treasury pays the payer back
    // in QUSDC by hand, and this records that transaction so the order ends refunded with proof.
    const tx = evidence?.trim() ?? "";
    if (!/^0x[0-9a-fA-F]{64}$/.test(tx)) throw new OpsActionError("Paste the treasury refund transaction hash (0x…)");
    const moved = await transitionOrder({
      orderId,
      from: ["reversed"],
      to: "refunded",
      actor: "ops",
      detail: { operator, treasuryRefundTx: tx },
    });
    if (!moved) throw new OpsActionError("Only reversed orders are refunded from the treasury");
    return;
  }

  if (action === "requery") {
    const [delivery] = await db()
      .select({ id: deliveries.id })
      .from(deliveries)
      .where(eq(deliveries.orderId, orderId))
      .orderBy(desc(deliveries.createdAt))
      .limit(1);
    if (!delivery) throw new OpsActionError("This order was never sent to a provider");
    await enqueueRequery(delivery.id);
    return;
  }

  if (action === "refund") {
    const moved = await transitionOrder({
      orderId,
      from: ["needs_review"],
      to: "failed",
      actor: "ops",
      detail: { operator, evidence: evidence ?? null },
      patch: { failureReason: "operator_refund" },
    });
    if (!moved) throw new OpsActionError("Only orders waiting for review can be refunded here");
    await enqueueOperator({ action: "refund", orderId, reason: REFUND_REASON.operator });
    return;
  }

  if (!evidence?.trim()) throw new OpsActionError("Add the evidence (provider transaction id or screenshot note)");
  const moved = await transitionOrder({
    orderId,
    from: ["needs_review"],
    to: "delivered",
    actor: "ops",
    detail: { operator, evidence: evidence.trim() },
    patch: { deliveredAt: new Date(), failureReason: null },
  });
  if (!moved) throw new OpsActionError("Only orders waiting for review can be marked delivered");
  await enqueueOperator({ action: "release", orderId });
}
