import { randomBytes } from "node:crypto";

import { and, eq, gt, inArray, lt } from "drizzle-orm";
import { type Address, type Hex, encodeFunctionData, getAddress, isAddress } from "viem";

import { INBOX } from "@/config/constants";
import { clientEnv, serverEnv } from "@/config/env";
import { payInboxFactoryAbi } from "@/lib/abi/pay-inbox-factory";
import { publicClient } from "@/server/chain/client";
import { activeChainId } from "@/server/chain/network";
import { sendOperatorTx } from "@/server/chain/operator";
import { quoteQieForExactQusdc } from "@/server/chain/qiedex";
import { db } from "@/server/db/client";
import { orders, payInboxes } from "@/server/db/schema";
import { QuoteError, type QuoteRequest, createQuote } from "@/server/orders/service";

/**
 * Pay a bill by sending QIE to its own address (S4, contracts/src/PayInbox.sol).
 *
 * 1. `openInbox`: a fresh escrow order id and the person's refund address give the inbox address (the factory
 *    answers before anything exists); the bill becomes a normal quote whose payer is that address, held 30 minutes.
 * 2. `tendInboxes` (worker, twice a minute): enough QIE arrived → the operator calls `deployAndPay` with the stored
 *    signed quote and the escrow takes over exactly as for any payment; some arrived → "received X of Y"; the hold
 *    ran out → everything goes back to the refund address (`deployAndSweep`); the escrow refunded a failed bill to
 *    the inbox → swept on to the refund address.
 * Nobody can send an inbox's money anywhere except the escrow (for its own order) or the refund address.
 */

export class InboxError extends Error {
  constructor(
    readonly code: "not_configured" | "bad_request",
    message: string,
  ) {
    super(message);
  }
}

function factoryAddress(): Address {
  const factory = serverEnv().PAY_INBOX_FACTORY;
  if (!factory) throw new InboxError("not_configured", "Paying by sending QIE isn’t open here yet");
  return getAddress(factory);
}

export interface InboxView {
  orderId: string;
  address: Address;
  refundTo: Address;
  status: string;
  orderStatus: string;
  receiptSlug: string;
  /** What to send: today's swap price plus the buffer (the rest comes back). */
  sendWei: string;
  receivedWei: string;
  expiresAt: string;
  chainId: number;
  /** EIP-681 payment request for wallets that read it (MetaMask Mobile with QIE added): `ethereum:<addr>@1990?value=`. */
  paymentUri: string;
  /**
   * What the QR holds: Todoku's page for this address (`/send/<orderId>`). A phone camera opens it, and a wallet's
   * scanner opens it in the wallet's own browser, where the page adds QIE to the wallet before sending. The EIP-681
   * link above fails in any wallet that doesn't have QIE yet, and no QR can add a network.
   */
  scanUrl: string;
  amountLocal: number;
  currency: string;
}

export async function openInbox(input: Omit<QuoteRequest, "payer" | "asset" | "onBehalf">, refundTo: string): Promise<InboxView> {
  if (!isAddress(refundTo) || BigInt(refundTo) === 0n) throw new InboxError("bad_request", "Enter the wallet address refunds should go to");
  const factory = factoryAddress();
  const refund = getAddress(refundTo);
  const chainOrderId = `0x${randomBytes(32).toString("hex")}` as Hex;
  const address = await publicClient().readContract({
    address: factory,
    abi: payInboxFactoryAbi,
    functionName: "inboxOf",
    args: [chainOrderId, refund],
  });

  const quote = await createQuote({
    ...input,
    payer: address,
    asset: "QIE",
    onBehalf: { owner: refund, chainOrderId, holdSeconds: INBOX.holdSeconds },
  });
  await db()
    .insert(payInboxes)
    .values({
      orderId: quote.orderId,
      address: address.toLowerCase(),
      factory: factory.toLowerCase(),
      orderKey: chainOrderId,
      refundTo: refund.toLowerCase(),
      expiresAt: new Date(quote.expiry * 1000),
    });
  const view = await inboxView(quote.orderId);
  if (!view) throw new Error("inbox not stored");
  return view;
}

export async function inboxView(orderId: string): Promise<InboxView | null> {
  const [row] = await db()
    .select({ inbox: payInboxes, order: orders })
    .from(payInboxes)
    .innerJoin(orders, eq(orders.id, payInboxes.orderId))
    .where(eq(payInboxes.orderId, orderId))
    .limit(1);
  if (!row) return null;
  const { inbox, order } = row;
  const swap = (order.terms as { swap?: { maxQieWei?: string } } | null)?.swap;
  const base = BigInt(swap?.maxQieWei ?? "0");
  const sendWei = (base * BigInt(10_000 + INBOX.bufferBps)) / 10_000n;
  const chainId = activeChainId();
  return {
    orderId,
    address: getAddress(inbox.address),
    refundTo: getAddress(inbox.refundTo),
    status: inbox.status,
    orderStatus: order.status,
    receiptSlug: order.receiptSlug,
    sendWei: sendWei.toString(),
    receivedWei: inbox.receivedWei,
    expiresAt: inbox.expiresAt.toISOString(),
    chainId,
    paymentUri: `ethereum:${getAddress(inbox.address)}@${chainId}?value=${sendWei.toString()}`,
    scanUrl: `${new URL(clientEnv.NEXT_PUBLIC_APP_URL).origin}/send/${orderId}`,
    amountLocal: Number(order.amountLocal),
    currency: order.currency,
  };
}

const OPEN = ["awaiting", "partial"];

/** The worker's watcher: pays, reports partial payments, refunds expired addresses and forwards escrow refunds. */
export async function tendInboxes(): Promise<{ paid: number; partial: number; refunded: number; swept: number }> {
  const result = { paid: 0, partial: 0, refunded: 0, swept: 0 };
  const client = publicClient();
  const open = await db()
    .select({ inbox: payInboxes, order: orders })
    .from(payInboxes)
    .innerJoin(orders, eq(orders.id, payInboxes.orderId))
    .where(inArray(payInboxes.status, OPEN));

  for (const { inbox, order } of open) {
    const address = getAddress(inbox.address);
    const balance = await client.getBalance({ address });
    const expired = inbox.expiresAt.getTime() <= Date.now();

    if (!expired && balance > 0n && order.status === "quoted") {
      // Enough for today's swap (exact-out for the quoted QUSDC, with QIEDEX's slippage)? Pay now.
      let need: bigint | null = null;
      try {
        need = (await quoteQieForExactQusdc(order.amountQusdc)).maxAmountInWei;
      } catch {
        need = null;
      }
      if (need !== null && balance >= need) {
        const quote = {
          payer: address,
          orderIds: [inbox.orderKey as Hex],
          amounts: [order.amountQusdc],
          expiry: BigInt(Math.floor(order.quoteExpiresAt.getTime() / 1000)),
        };
        const sent = await sendOperatorTx({
          purpose: "inbox_pay",
          refId: order.id,
          to: getAddress(inbox.factory),
          data: encodeFunctionData({
            abi: payInboxFactoryAbi,
            functionName: "deployAndPay",
            args: [inbox.orderKey as Hex, getAddress(inbox.refundTo), quote, order.quoteSignature as Hex],
          }),
        }).catch((error: unknown) => {
          console.error(`[inbox] pay ${order.id} failed`, error);
          return null;
        });
        if (sent?.txHash) {
          await db()
            .update(payInboxes)
            .set({ status: "paid", receivedWei: balance.toString(), payTxHash: sent.txHash, updatedAt: new Date() })
            .where(eq(payInboxes.orderId, order.id));
          result.paid++;
          continue;
        }
      }
      if (inbox.receivedWei !== balance.toString() || inbox.status !== "partial") {
        await db()
          .update(payInboxes)
          .set({ status: "partial", receivedWei: balance.toString(), updatedAt: new Date() })
          .where(eq(payInboxes.orderId, order.id));
        result.partial++;
      }
      continue;
    }

    // Paid on an earlier run whose status write was lost: the escrow has it (the indexer moved the order on).
    if (balance === 0n && !["quoted", "expired"].includes(order.status)) {
      await db().update(payInboxes).set({ status: "paid", updatedAt: new Date() }).where(eq(payInboxes.orderId, order.id));
      continue;
    }

    if (expired || order.status !== "quoted") {
      if (balance > 0n) {
        const swept = await sweep(inbox, "inbox_refund");
        if (swept) result.refunded++;
      } else {
        await db().update(payInboxes).set({ status: "expired", updatedAt: new Date() }).where(eq(payInboxes.orderId, order.id));
      }
    }
  }

  // A paid bill the escrow refunded (delivery failed) or the payer reclaimed: the QUSDC sits in the inbox until swept.
  const refunded = await db()
    .select({ inbox: payInboxes })
    .from(payInboxes)
    .innerJoin(orders, eq(orders.id, payInboxes.orderId))
    .where(and(eq(payInboxes.status, "paid"), inArray(orders.status, ["refunded"])));
  for (const { inbox } of refunded) {
    if (await sweep(inbox, "inbox_sweep")) result.swept++;
  }

  // Late or second transfers: an address already paid, refunded or expired that holds QIE again (an exchange
  // withdrawal that arrived late, a payment sent twice) sends it back to the refund address. Watched for a week.
  const finished = await db()
    .select({ inbox: payInboxes })
    .from(payInboxes)
    .where(and(inArray(payInboxes.status, ["paid", "refunded", "expired"]), gt(payInboxes.updatedAt, new Date(Date.now() - 7 * 24 * 60 * 60 * 1000))));
  for (const { inbox } of finished) {
    const balance = await client.getBalance({ address: getAddress(inbox.address) }).catch(() => 0n);
    if (balance === 0n) continue;
    if (await sweep(inbox, "inbox_late_refund", `${inbox.orderId}:${balance.toString()}`)) result.refunded++;
  }

  // Tidy: addresses that never received anything and are long past their hold.
  await db()
    .update(payInboxes)
    .set({ status: "expired", updatedAt: new Date() })
    .where(and(eq(payInboxes.status, "awaiting"), lt(payInboxes.expiresAt, new Date(Date.now() - 24 * 60 * 60 * 1000))));
  return result;
}

async function sweep(
  inbox: typeof payInboxes.$inferSelect,
  purpose: "inbox_refund" | "inbox_sweep" | "inbox_late_refund",
  refId: string = inbox.orderId,
): Promise<boolean> {
  const sent = await sendOperatorTx({
    purpose,
    refId,
    to: getAddress(inbox.factory),
    data: encodeFunctionData({
      abi: payInboxFactoryAbi,
      functionName: "deployAndSweep",
      args: [inbox.orderKey as Hex, getAddress(inbox.refundTo)],
    }),
  }).catch((error: unknown) => {
    console.error(`[inbox] ${purpose} ${inbox.orderId} failed`, error);
    return null;
  });
  if (!sent?.txHash) return false;
  await db()
    .update(payInboxes)
    .set({ status: "refunded", sweepTxHash: sent.txHash, updatedAt: new Date() })
    .where(eq(payInboxes.orderId, inbox.orderId));
  return true;
}

export { QuoteError };
