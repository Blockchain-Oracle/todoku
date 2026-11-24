import { and, eq, isNotNull, isNull, ne, or } from "drizzle-orm";
import { type Hex, getAddress, parseEventLogs } from "viem";

import { QIE_CONTRACTS } from "@/config/chain";
import { LOAN } from "@/config/constants";
import { qTokenAbi } from "@/lib/abi/qielend";
import { publicClient } from "@/server/chain/client";
import { activeNetwork } from "@/server/chain/network";
import { db } from "@/server/db/client";
import { orders } from "@/server/db/schema";
import { orderById } from "@/server/orders/transition";

/**
 * "Paid with a loan" on the receipt (C11). The browser posts the QIELend borrow that funded a payment; it is only
 * recorded after the chain agrees: a successful call to QIELend's QUSDC market, a Borrow event for the order's
 * payer with no Failure beside it, mined in the hours before the order was priced. A borrow funds one paid payment
 * (a bulk sale's lines share it); one left on a price that was never paid (it expired in the wallet, or the payment
 * reverted) moves to the payment that landed. Posting the same hash again is a no-op.
 */

export type AttachLoanResult =
  | { ok: true; amountQusdc: bigint }
  | { ok: false; status: 404 | 409 | 422; code: string };

export async function attachLoan(orderId: string, txHash: Hex): Promise<AttachLoanResult> {
  if (activeNetwork() !== "mainnet") return { ok: false, status: 409, code: "not_on_this_network" };
  const order = await orderById(orderId);
  if (!order) return { ok: false, status: 404, code: "not_found" };
  const hash = txHash.toLowerCase() as Hex;
  if (order.loanTxHash) {
    return order.loanTxHash === hash
      ? { ok: true, amountQusdc: order.loanAmountQusdc ?? 0n }
      : { ok: false, status: 409, code: "has_loan" };
  }

  // One borrow, one payment: refuse a hash already on another payment that was paid.
  const otherPayment = order.batchId ? or(isNull(orders.batchId), ne(orders.batchId, order.batchId)) : ne(orders.id, order.id);
  const [elsewhere] = await db()
    .select({ id: orders.id })
    .from(orders)
    .where(and(eq(orders.loanTxHash, hash), otherPayment, isNotNull(orders.paidAt)))
    .limit(1);
  if (elsewhere) return { ok: false, status: 409, code: "loan_used" };

  const client = publicClient();
  const receipt = await client.getTransactionReceipt({ hash }).catch(() => null);
  if (!receipt || receipt.status !== "success") return { ok: false, status: 422, code: "not_found_on_chain" };
  const market = getAddress(QIE_CONTRACTS.qieLendQQusdc);
  if (!receipt.to || getAddress(receipt.to) !== market) return { ok: false, status: 422, code: "not_a_borrow" };

  const marketLogs = receipt.logs.filter((log) => getAddress(log.address) === market);
  const events = parseEventLogs({ abi: qTokenAbi, logs: marketLogs });
  if (events.some((e) => e.eventName === "Failure")) return { ok: false, status: 422, code: "borrow_failed" };
  const payer = getAddress(order.payer);
  const borrow = events.find((e) => e.eventName === "Borrow" && getAddress(e.args.borrower) === payer);
  if (!borrow || borrow.eventName !== "Borrow") return { ok: false, status: 422, code: "not_payers_borrow" };

  // Mined before the order was priced (a fresh price comes after the borrow), and not long before.
  const block = await client.getBlock({ blockNumber: receipt.blockNumber });
  const borrowedAt = Number(block.timestamp);
  const pricedAt = Math.floor(order.createdAt.getTime() / 1000);
  const skew = 10 * 60;
  if (borrowedAt > pricedAt + skew || borrowedAt < pricedAt - LOAN.attachWindowSeconds) {
    return { ok: false, status: 422, code: "outside_window" };
  }

  const amountQusdc = borrow.args.borrowAmount;
  // Off any earlier price that was never paid, then onto this payment.
  await db()
    .update(orders)
    .set({ loanTxHash: null, loanAmountQusdc: null })
    .where(and(eq(orders.loanTxHash, hash), otherPayment, isNull(orders.paidAt)));
  const written = await db()
    .update(orders)
    .set({ loanTxHash: hash, loanAmountQusdc: amountQusdc })
    .where(
      and(
        isNull(orders.loanTxHash),
        eq(orders.payer, order.payer),
        order.batchId ? eq(orders.batchId, order.batchId) : eq(orders.id, order.id),
      ),
    )
    .returning({ id: orders.id });
  if (written.length === 0) {
    // Another request got there first: fine if it recorded this same borrow.
    const latest = await orderById(order.id);
    if (latest?.loanTxHash !== hash) return { ok: false, status: 409, code: "has_loan" };
  }
  return { ok: true, amountQusdc };
}
