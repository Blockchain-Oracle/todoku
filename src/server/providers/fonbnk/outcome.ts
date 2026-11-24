import { FONBNK } from "@/config/constants";

import type { VtpassOutcome } from "../vtpass/outcome";
import type { FonbnkOrder } from "./client";

/**
 * A Fonbnk order's status as the delivery engine's outcome (docs: order-statuses.md, read 2026-11-24). The engine's
 * outcome type was written for VTpass; Fonbnk fills the same fields, with its status as the code.
 *
 * - `payout_successful` is delivered: the escrow releases.
 * - Any `refund_*` is failed: Fonbnk only refunds once the payout can't be delivered, and never goes back to paying
 *   out, so the escrow refunds the payer at once (the balance comes back to Todoku on its own).
 * - A deposit that ended cancelled, expired or invalid: our own balance was the deposit, so nothing turns up late;
 *   after `deadEndFailAfterSeconds` it counts as failed. Before that it is pending (Fonbnk says they can still move).
 * - Everything else is pending, including `payout_failed`, which Fonbnk retries.
 */

const DEAD_ENDS = new Set(["deposit_canceled", "deposit_expired", "deposit_invalid"]);

function outcome(partial: Partial<VtpassOutcome> & Pick<VtpassOutcome, "kind" | "reason">): VtpassOutcome {
  return {
    code: null,
    innerStatus: null,
    secret: null,
    vault: null,
    details: null,
    units: null,
    charged: null,
    transactionId: null,
    floatEmpty: false,
    ...partial,
  };
}

export function classifyFonbnk(
  order: FonbnkOrder | null,
  context: { dispatchedAt: Date | null; amountLocal: number; now?: number },
): VtpassOutcome {
  const now = context.now ?? Date.now();
  const age = context.dispatchedAt ? (now - context.dispatchedAt.getTime()) / 1000 : 0;
  if (!order) {
    // No Fonbnk order with our reference this long after sending: nothing was bought.
    return age > FONBNK.deadEndFailAfterSeconds
      ? outcome({ kind: "failed", reason: "not_processed", code: "no_order" })
      : outcome({ kind: "pending", reason: "no_record", code: "no_order" });
  }
  const base = { code: order.status, innerStatus: order.status, transactionId: order._id };
  if (order.status === "payout_successful") {
    const received = Number(order.payout?.cashout?.amountAfterFees ?? Number.NaN);
    // Less than bought is a mismatch for an operator (the engine holds the money); equal or a little more is fine.
    const charged = Number.isFinite(received) && received + 0.01 < context.amountLocal ? received : null;
    return outcome({ ...base, kind: "delivered", reason: "delivered", charged });
  }
  if (order.status.startsWith("refund_")) return outcome({ ...base, kind: "failed", reason: "provider_failed" });
  if (DEAD_ENDS.has(order.status) && age > FONBNK.deadEndFailAfterSeconds) {
    // An invalid merchant-balance deposit means the balance couldn't cover it: pause Fonbnk quoting too.
    const empty = order.status === "deposit_invalid";
    return outcome({ ...base, kind: "failed", reason: empty ? "float_empty" : "not_processed", floatEmpty: empty });
  }
  return outcome({ ...base, kind: "pending", reason: "processing" });
}

/** Fonbnk refused to create the order: nothing was bought, so the escrow refunds. */
export function refusedOutcome(code: string | null): VtpassOutcome {
  return outcome({ kind: "failed", reason: "not_processed", code: code ?? "refused" });
}

/** Fonbnk didn't answer: ask again later (silence is never a result). */
export function unreachableOutcome(): VtpassOutcome {
  return outcome({ kind: "pending", reason: "processing", code: "unreachable" });
}
