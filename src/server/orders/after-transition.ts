import { serverEnv } from "@/config/env";
import { enqueueTelegramNotify, enqueueTelegramOps } from "@/server/jobs/queues";

import type { OrderRow } from "./transition";

/**
 * What follows an order's move, outside its transaction: Telegram notices for whoever follows the order (C15) and
 * alerts for operators. Queued a few seconds late so the job reads the committed state; never fails the move.
 */

const NOTIFY = new Set(["released", "refunded"]);
const OPS = new Set(["needs_review", "delivered_after_refund"]);

export async function afterTransition(order: OrderRow): Promise<void> {
  if (!serverEnv().TELEGRAM_BOT_TOKEN) return;
  try {
    if (NOTIFY.has(order.status)) await enqueueTelegramNotify(order.id, order.status);
    if (OPS.has(order.status)) {
      await enqueueTelegramOps({ kind: order.status === "needs_review" ? "needs_review" : "late_delivery", ref: order.id });
    }
  } catch (error) {
    console.warn("[telegram] couldn't queue a notice", error instanceof Error ? error.message : error);
  }
}
