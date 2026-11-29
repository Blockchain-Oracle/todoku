import type { PgBoss } from "pg-boss";

import { runOperatorJob } from "@/server/chain/operator";
import { publishFeedIfDue } from "@/server/rates/feed";
import { accrueMissedRewards, payoutRewards } from "@/server/rewards";
import { requery, vend } from "@/server/delivery";
import { tendDrops } from "@/server/drops";
import { tendInboxes } from "@/server/inbox";
import { INBOX } from "@/config/constants";
import { purgeExpired } from "@/server/oauth/grants";
import { notifyOps, notifyOrder, sendDueReminders } from "@/server/telegram/notices";
import {
  type OperatorJob,
  QUEUES,
  type RequeryJob,
  type TelegramNotifyJob,
  type TelegramOpsJob,
  type VendJob,
  ensureQueues,
} from "@/server/jobs/queues";
import { checkSolvency, expireQuotes, refreshFloat, refreshFonbnkFloat, refreshRates, sweep } from "@/server/system/timed";

/**
 * Worker queues: concurrency per the plan (vend 4, requery 4, operator 1) and the timed jobs.
 * Every handler is idempotent; pg-boss may run a job again after a crash or an expiry.
 */

const EVERY_MINUTE = "* * * * *";
const EVERY_FIVE_MINUTES = "*/5 * * * *";
const DAILY = "17 3 * * *";

function logged<T>(name: string, fn: (data: T) => Promise<unknown>) {
  return async (jobs: { data: T }[]) => {
    for (const job of jobs) {
      try {
        const result = await fn(job.data);
        if (result && typeof result === "object" && Object.values(result).some((v) => v)) {
          console.log(`[${name}]`, JSON.stringify(result, (_, v) => (typeof v === "bigint" ? v.toString() : v)));
        }
      } catch (error) {
        console.error(`[${name}] failed`, error instanceof Error ? error.message : error);
        throw error;
      }
    }
  };
}

export async function registerJobs(boss: PgBoss): Promise<void> {
  await ensureQueues(boss);

  await boss.work<VendJob>(
    QUEUES.vend,
    { localConcurrency: 4, batchSize: 1, pollingIntervalSeconds: 1 },
    logged(QUEUES.vend, (d: VendJob) => vend(d.orderId).then((r) => ({ order: d.orderId, result: r }))),
  );
  await boss.work<RequeryJob>(
    QUEUES.requery,
    { localConcurrency: 4, batchSize: 1, pollingIntervalSeconds: 1 },
    logged(QUEUES.requery, (d: RequeryJob) => requery(d.deliveryId).then((o) => o && { delivery: d.deliveryId, outcome: o.kind })),
  );
  await boss.work<OperatorJob>(
    QUEUES.operator,
    { localConcurrency: 1, batchSize: 1, pollingIntervalSeconds: 1 },
    logged(QUEUES.operator, (d: OperatorJob) => runOperatorJob(d).then((r) => ({ ...d, result: r }))),
  );

  await boss.work(QUEUES.expireQuotes, logged(QUEUES.expireQuotes, () => expireQuotes().then((n) => ({ expired: n }))));
  await boss.work(QUEUES.sweep, logged(QUEUES.sweep, () => sweep()));
  await boss.work(QUEUES.rates, logged(QUEUES.rates, () => refreshRates()));
  await boss.work(QUEUES.float, logged(QUEUES.float, () => Promise.all([refreshFloat(), refreshFonbnkFloat()]).then(() => null)));
  await boss.work(QUEUES.solvency, logged(QUEUES.solvency, () => checkSolvency().then(() => null)));

  await boss.work(QUEUES.feed, logged(QUEUES.feed, () => publishFeedIfDue().then((r) => (r.published ? r : null))));
  await boss.work(
    QUEUES.rewards,
    logged(QUEUES.rewards, async () => {
      const missed = await accrueMissedRewards();
      const payout = await payoutRewards();
      // Quiet when there was nothing to do.
      return missed || ("sent" in payout && (payout.sent || payout.waiting)) ? { missed, ...payout } : null;
    }),
  );

  await boss.work(
    QUEUES.drops,
    logged(QUEUES.drops, async () => {
      const r = await tendDrops();
      return r.voided || r.returning || r.lapsed ? r : null;
    }),
  );

  // Bill addresses (S4): looked at twice a minute, since a person is waiting on the page for their QIE to be seen.
  await boss.work(
    QUEUES.inboxes,
    logged(QUEUES.inboxes, async () => {
      const first = await tendInboxes();
      await new Promise((r) => setTimeout(r, INBOX.watchEverySeconds * 1000));
      const second = await tendInboxes();
      const total = { paid: first.paid + second.paid, partial: first.partial + second.partial, refunded: first.refunded + second.refunded, swept: first.swept + second.swept };
      return total.paid || total.partial || total.refunded || total.swept ? total : null;
    }),
  );

  // Telegram: no-ops without a bot token.
  await boss.work<TelegramNotifyJob>(
    QUEUES.telegramNotify,
    { localConcurrency: 2, batchSize: 1, pollingIntervalSeconds: 1 },
    logged(QUEUES.telegramNotify, (d: TelegramNotifyJob) => notifyOrder(d.orderId, d.status).then((r) => r?.sent && { order: d.orderId, ...r })),
  );
  await boss.work<TelegramOpsJob>(
    QUEUES.telegramOps,
    logged(QUEUES.telegramOps, (d: TelegramOpsJob) => notifyOps(d).then((r) => r?.sent && { kind: d.kind, ...r })),
  );
  await boss.work(QUEUES.oauthPurge, logged(QUEUES.oauthPurge, () => purgeExpired().then(() => null)));
  await boss.work(
    QUEUES.telegramReminders,
    logged(QUEUES.telegramReminders, () => sendDueReminders().then((r) => (r && (r.sent || r.moved) ? r : null))),
  );

  for (const name of [
    QUEUES.expireQuotes,
    QUEUES.sweep,
    QUEUES.rates,
    QUEUES.float,
    QUEUES.solvency,
    QUEUES.rewards,
    QUEUES.drops,
    QUEUES.inboxes,
    QUEUES.telegramReminders,
  ]) {
    await boss.schedule(name, EVERY_MINUTE);
  }
  await boss.schedule(QUEUES.feed, EVERY_FIVE_MINUTES);
  await boss.schedule(QUEUES.oauthPurge, DAILY);
  // Recover anything a previous run left behind straight away, not a minute from now.
  await boss.send(QUEUES.sweep, {});
  await boss.send(QUEUES.feed, {});
}
