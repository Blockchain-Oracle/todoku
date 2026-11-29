import { PgBoss } from "pg-boss";

import { DB } from "@/config/constants";
import { serverEnv } from "@/config/env";

/**
 * pg-boss (pattern copied from Todoku's src/server/jobs/boss.ts). The worker supervises, schedules and migrates;
 * the web app only sends. The bridge uses its own database, so its queues never meet Todoku's.
 */
export function createBoss(mode: "web" | "worker"): PgBoss {
  const isWorker = mode === "worker";
  const boss = new PgBoss({
    connectionString: serverEnv().DATABASE_URL,
    application_name: isWorker ? "bridge-worker-boss" : "bridge-web-boss",
    supervise: isWorker,
    schedule: isWorker,
    migrate: isWorker,
    max: DB.bossPoolMax,
  });
  boss.on("error", (error) => console.error(`[pg-boss:${mode}]`, error));
  return boss;
}
