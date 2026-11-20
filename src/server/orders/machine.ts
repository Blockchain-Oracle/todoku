/**
 * The order state machine (binding rule 1: one lifecycle for every service and every surface).
 *
 *   quoted → awaiting_payment → held → delivering → delivered → released
 *                                       delivering → failed → refunded
 *                                       delivering → needs_review → (delivering | failed | delivered)
 *   quoted | awaiting_payment → expired   (a payment that still lands before the on-chain expiry → held)
 *   held | delivering | needs_review | failed → reclaimed    (the payer took it back after the window)
 *   released → reversed → refunded        (a late provider reversal, refunded from the treasury)
 *   refunded | reclaimed → delivered_after_refund            (a late delivery: token withheld, loss logged)
 *
 * The same table is enforced by a database trigger (drizzle/0001_order_state_guard.sql).
 */

export const ORDER_STATUSES = [
  "quoted",
  "awaiting_payment",
  "held",
  "delivering",
  "delivered",
  "released",
  "failed",
  "refunded",
  "reclaimed",
  "needs_review",
  "expired",
  "reversed",
  "delivered_after_refund",
] as const;

export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const TRANSITIONS: Readonly<Record<OrderStatus, readonly OrderStatus[]>> = {
  quoted: ["awaiting_payment", "held", "expired"],
  awaiting_payment: ["held", "expired"],
  expired: ["held"],
  held: ["delivering", "reclaimed", "failed"],
  delivering: ["delivered", "failed", "needs_review", "reclaimed"],
  needs_review: ["delivering", "delivered", "failed", "reclaimed"],
  delivered: ["released", "failed"],
  failed: ["refunded", "delivered", "reclaimed"],
  released: ["reversed"],
  reversed: ["refunded"],
  refunded: ["delivered_after_refund"],
  reclaimed: ["delivered_after_refund"],
  delivered_after_refund: [],
};

/** States where nothing further normally happens (late provider outcomes are the only exceptions). */
export const TERMINAL_STATUSES: ReadonlySet<OrderStatus> = new Set([
  "released",
  "refunded",
  "reclaimed",
  "expired",
  "delivered_after_refund",
]);

/** States in which the payer's money sits in the escrow. */
export const ESCROWED_STATUSES: ReadonlySet<OrderStatus> = new Set([
  "held",
  "delivering",
  "needs_review",
  "delivered",
  "failed",
]);

/** States whose naira value is reserved against the provider float (D8). */
export const FLOAT_RESERVING_STATUSES: ReadonlySet<OrderStatus> = new Set([
  "quoted",
  "awaiting_payment",
  "held",
  "delivering",
  "needs_review",
]);

export function canTransition(from: OrderStatus, to: OrderStatus): boolean {
  return TRANSITIONS[from].includes(to);
}

export class IllegalTransitionError extends Error {
  constructor(
    readonly from: OrderStatus,
    readonly to: OrderStatus,
  ) {
    super(`Illegal order transition ${from} → ${to}`);
    this.name = "IllegalTransitionError";
  }
}

export function assertTransition(from: OrderStatus, to: OrderStatus): void {
  if (!canTransition(from, to)) throw new IllegalTransitionError(from, to);
}

export function isOrderStatus(value: string): value is OrderStatus {
  return (ORDER_STATUSES as readonly string[]).includes(value);
}
