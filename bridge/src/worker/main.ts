import path from "node:path";

import { migrate } from "drizzle-orm/node-postgres/migrator";

import { WORKER } from "@/config/constants";
import { db, pool } from "@/server/db/client";
import { createBoss } from "@/server/jobs/boss";
import { WORKER_PROCESS, writeHeartbeat } from "@/server/system/heartbeat";

/**
 * The bridge worker: migrate → pg-boss → heartbeat. Later stages register the transfer watcher, QIE bridge
 * nudges, the fee-cover drip and ops alerts here.
 */
async function main(): Promise<void> {
  const migrationsFolder = process.env.MIGRATIONS_DIR ?? path.resolve(process.cwd(), "drizzle");
  console.log(`[worker] starting; migrating from ${migrationsFolder}`);
  await migrate(db(), { migrationsFolder });

  const boss = createBoss("worker");
  await boss.start();
  console.log("[worker] pg-boss started");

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
