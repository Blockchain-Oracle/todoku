import path from "node:path";

import { migrate } from "drizzle-orm/node-postgres/migrator";

import { WORKER } from "@/config/constants";
import { serverEnv } from "@/config/env";
import { db, pool } from "@/server/db/client";
import { createBoss } from "@/server/jobs/boss";
import { WORKER_PROCESS, writeHeartbeat } from "@/server/system/heartbeat";

/**
 * The worker process: migrate → start pg-boss → register handlers → heartbeat.
 * Later stages add the indexer loop, the delivery and settlement queues and the Telegram runner here.
 */
async function main(): Promise<void> {
  const env = serverEnv();
  const migrationsFolder = process.env.MIGRATIONS_DIR ?? path.resolve(process.cwd(), "drizzle");

  console.log(`[worker] starting (${env.APP_ENV}); migrating from ${migrationsFolder}`);
  await migrate(db(), { migrationsFolder });
  console.log("[worker] database migrated");

  const boss = createBoss("worker");
  await boss.start();
  console.log("[worker] pg-boss started");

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
    await boss.stop({ graceful: true, timeout: 30_000 });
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
