import path from "node:path";

import { migrate } from "drizzle-orm/node-postgres/migrator";

import { WORKER } from "@/config/constants";
import { serverEnv } from "@/config/env";
import { flushLedger } from "@/server/chain/signer";
import { db, pool } from "@/server/db/client";
import { runDrip } from "@/server/drip/send";
import { createBoss } from "@/server/jobs/boss";
import { type DripJob, ensureQueues, QUEUES } from "@/server/jobs/queues";
import { checkAndAlert } from "@/server/system/alerts";
import { WORKER_PROCESS, writeHeartbeat } from "@/server/system/heartbeat";
import { watchOnce } from "@/server/transfers/watcher";

/** Watch open transfers every few seconds (QIE has no public WebSocket, so we poll). */
const WATCH_EVERY_MS = 5_000;
const LEDGER_EVERY_MS = 30_000;
/** Ops alerts (fee cover low, a router down, stalled transfers): checked every five minutes. */
const ALERTS_EVERY_MS = 5 * 60_000;

/** The bridge worker: migrate → pg-boss (fee cover) → transfer watcher → ledger flush → heartbeat. */
async function main(): Promise<void> {
  serverEnv();
  const migrationsFolder = process.env.MIGRATIONS_DIR ?? path.resolve(process.cwd(), "drizzle");
  console.log(`[worker] starting; migrating from ${migrationsFolder}`);
  await migrate(db(), { migrationsFolder });

  const boss = createBoss("worker");
  await boss.start();
  await ensureQueues(boss);
  await boss.work<DripJob>(QUEUES.drip, { localConcurrency: 1 }, async ([job]) => {
    if (job) await runDrip(job.data.dripId);
  });
  console.log(`[worker] pg-boss started; fee cover ${serverEnv().DRIP_KEY ? "on" : "off (no DRIP_KEY)"}`);

  let watching = false;
  const watch = async () => {
    if (watching) return;
    watching = true;
    try {
      await watchOnce();
    } catch (error) {
      console.error("[worker] watcher", error);
    } finally {
      watching = false;
    }
  };
  const watchTimer = setInterval(watch, WATCH_EVERY_MS);
  const ledgerTimer = setInterval(() => void flushLedger().catch((e) => console.error("[worker] ledger", e)), LEDGER_EVERY_MS);
  const alertsTimer = setInterval(() => void checkAndAlert().catch((e) => console.error("[worker] alerts", e)), ALERTS_EVERY_MS);

  const beat = () =>
    writeHeartbeat(db(), WORKER_PROCESS, { pid: process.pid }).catch((error) => {
      console.error("[worker] heartbeat failed", error);
    });
  await beat();
  const heartbeatTimer = setInterval(beat, WORKER.heartbeatIntervalMs);

  let stopping = false;
  const shutdown = async (signal: string) => {
    if (stopping) return;
    stopping = true;
    console.log(`[worker] ${signal} received, stopping`);
    clearInterval(heartbeatTimer);
    clearInterval(watchTimer);
    clearInterval(ledgerTimer);
    clearInterval(alertsTimer);
    await boss.stop({ graceful: true, timeout: 30_000 });
    await pool().end();
    process.exit(0);
  };
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
  process.on("SIGINT", () => void shutdown("SIGINT"));
}

main().catch((error) => {
  console.error("[worker] fatal", error);
  process.exit(1);
});
