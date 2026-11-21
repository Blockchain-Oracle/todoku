import path from "node:path";

import { migrate } from "drizzle-orm/node-postgres/migrator";

import { WORKER } from "@/config/constants";
import { serverEnv } from "@/config/env";
import { db, pool } from "@/server/db/client";
import { startIndexer } from "@/server/chain/indexer";
import { createBoss } from "@/server/jobs/boss";
import { setWorkerBoss } from "@/server/jobs/queues";
import { WORKER_PROCESS, writeHeartbeat } from "@/server/system/heartbeat";

import { registerJobs } from "./jobs";

/**
 * The worker process: migrate → start pg-boss → register queues and timed jobs → escrow indexer → heartbeat.
 * Later stages add the rewards lane and the Telegram runner here.
 */
async function main(): Promise<void> {
  const env = serverEnv();
  const migrationsFolder = process.env.MIGRATIONS_DIR ?? path.resolve(process.cwd(), "drizzle");

  console.log(`[worker] starting (${env.APP_ENV}); migrating from ${migrationsFolder}`);
  await migrate(db(), { migrationsFolder });
  console.log("[worker] database migrated");

  const boss = createBoss("worker");
  await boss.start();
  setWorkerBoss(boss);
  await registerJobs(boss);
  console.log("[worker] pg-boss started, jobs registered");

  const indexerAbort = new AbortController();
  const indexer = env.ESCROW_ADDRESS ? startIndexer(indexerAbort.signal) : Promise.resolve();
  if (env.ESCROW_ADDRESS) console.log(`[worker] indexing escrow ${env.ESCROW_ADDRESS} on ${env.QIE_NETWORK}`);
  else console.warn("[worker] ESCROW_ADDRESS is not set: the indexer is off");

  const beat = () =>
    writeHeartbeat(db(), WORKER_PROCESS, { env: env.APP_ENV, pid: process.pid }).catch((error) => {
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
    indexerAbort.abort();
    await boss.stop({ graceful: true, timeout: 30_000 });
    await indexer;
    await pool().end();
    console.log("[worker] stopped");
    process.exit(0);
  };
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
  process.on("SIGINT", () => void shutdown("SIGINT"));
}

main().catch((error) => {
  console.error("[worker] fatal", error);
  process.exit(1);
});
