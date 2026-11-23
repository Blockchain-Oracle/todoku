import type { PgBoss, Queue, SendOptions } from "pg-boss";

import { webBoss } from "./boss";

/**
 * Every background queue, its pg-boss settings, and one `enqueue` helper that works in both processes: the
 * worker registers its own full instance at start-up; the web app falls back to its send-only instance.
 */

export const QUEUES = {
  /** Buy the item from the provider for an order the escrow holds. Never retried by pg-boss (D-vend). */
  vend: "delivery.vend",
  /** Ask the provider for the outcome of a dispatched purchase (requery ladder). */
  requery: "delivery.requery",
  /** Operator-signed escrow transactions (release, refund), one at a time. */
  operator: "chain.operator",
  /** Timed jobs. */
  expireQuotes: "orders.expire",
  sweep: "orders.sweep",
  rates: "rates.refresh",
  float: "float.refresh",
  solvency: "escrow.solvency",
  /** Publish the naira rate to the on-chain feed when it moved or went stale (C18). */
  feed: "feed.publish",
  /** Send pending cashback and referral rewards from the rewards wallet (C12, C21). */
  rewards: "rewards.payout",
  /** Drops (C13): void failed claims, send ended pots home, lapse unfunded drops. */
  drops: "drops.tend",
} as const;

export type QueueName = (typeof QUEUES)[keyof typeof QUEUES];

export interface VendJob {
  orderId: string;
}

export interface RequeryJob {
  deliveryId: string;
}

/** `claim`: move a drop claim's amount out of its pot (C13). `reclaim_pot`: send an ended drop's remainder home. */
export type OperatorAction = "release" | "refund" | "claim" | "reclaim_pot";

export interface OperatorJob {
  action: OperatorAction;
  /** The order (for `reclaim_pot`, the drop id). */
  orderId: string;
  /** Refund reason code stored on chain (REFUND_REASON). */
  reason?: number;
}

/** Queue settings. `stately` keeps at most one queued and one active job per singleton key. */
export const QUEUE_OPTIONS: Record<QueueName, Omit<Queue, "name">> = {
  [QUEUES.vend]: { policy: "stately", retryLimit: 0, expireInSeconds: 120 },
  [QUEUES.requery]: { policy: "stately", retryLimit: 3, retryDelay: 10, retryBackoff: true, expireInSeconds: 120 },
  [QUEUES.operator]: { policy: "stately", retryLimit: 8, retryDelay: 15, retryBackoff: true, expireInSeconds: 180 },
  [QUEUES.expireQuotes]: { policy: "exclusive", retryLimit: 0, expireInSeconds: 60 },
  [QUEUES.sweep]: { policy: "exclusive", retryLimit: 0, expireInSeconds: 240 },
  [QUEUES.rates]: { policy: "exclusive", retryLimit: 0, expireInSeconds: 60 },
  [QUEUES.float]: { policy: "exclusive", retryLimit: 0, expireInSeconds: 60 },
  [QUEUES.solvency]: { policy: "exclusive", retryLimit: 0, expireInSeconds: 60 },
  [QUEUES.feed]: { policy: "exclusive", retryLimit: 0, expireInSeconds: 180 },
  [QUEUES.rewards]: { policy: "exclusive", retryLimit: 0, expireInSeconds: 300 },
  [QUEUES.drops]: { policy: "exclusive", retryLimit: 0, expireInSeconds: 60 },
};

let workerBoss: PgBoss | undefined;

/** Called once by the worker after `boss.start()`, so jobs sent from worker code reuse its instance. */
export function setWorkerBoss(boss: PgBoss): void {
  workerBoss = boss;
}

async function boss(): Promise<PgBoss> {
  return workerBoss ?? webBoss();
}

/** Creates any queue that does not exist yet (the worker runs this before it starts working). */
export async function ensureQueues(instance: PgBoss): Promise<void> {
  for (const [name, options] of Object.entries(QUEUE_OPTIONS)) {
    if (!(await instance.getQueue(name))) await instance.createQueue(name, options);
  }
}

/** Sends a job. Returns null when a stately queue already has the same key queued (that is fine: it runs). */
export async function enqueue(name: QueueName, data: object, options: SendOptions = {}): Promise<string | null> {
  return (await boss()).send(name, data, options);
}

export const enqueueVend = (orderId: string, startAfter?: Date) =>
  enqueue(QUEUES.vend, { orderId } satisfies VendJob, { singletonKey: orderId, ...(startAfter ? { startAfter } : {}) });

export const enqueueRequery = (deliveryId: string, startAfter?: Date) =>
  enqueue(QUEUES.requery, { deliveryId } satisfies RequeryJob, {
    singletonKey: deliveryId,
    ...(startAfter ? { startAfter } : {}),
  });

export const enqueueOperator = (job: OperatorJob) =>
  enqueue(QUEUES.operator, job, { singletonKey: `${job.action}:${job.orderId}` });

/** Runs the rewards payout soon (after a release); the minute schedule catches anything else. */
export const enqueueRewardsPayout = () => enqueue(QUEUES.rewards, {});

