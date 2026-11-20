import { PgBoss } from "pg-boss";

import { serverEnv } from "@/config/env";

/**
 * pg-boss instances.
 *
 * - The web app sends jobs only: no supervision, no cron, no migrations (the worker owns those).
 * - The worker runs the full instance: it migrates the pg-boss schema, supervises queues and runs cron.
 */
export type BossMode = "web" | "worker";

type BossGlobals = { __todokuBoss?: Promise<PgBoss> };
const globals = globalThis as unknown as BossGlobals;

export function createBoss(mode: BossMode): PgBoss {
  const isWorker = mode === "worker";
  const boss = new PgBoss({
    connectionString: serverEnv().DATABASE_URL,
    application_name: isWorker ? "todoku-worker-boss" : "todoku-web-boss",
    supervise: isWorker,
    schedule: isWorker,
    migrate: isWorker,
    max: isWorker ? 10 : 3,
  });
  boss.on("error", (error) => {
    console.error(`[pg-boss:${mode}]`, error);
  });
  return boss;
}

/** The web app's send-only instance, started once per process. */
export function webBoss(): Promise<PgBoss> {
  if (!globals.__todokuBoss) {
    const boss = createBoss("web");
    globals.__todokuBoss = boss.start().then(() => boss);
  }
  return globals.__todokuBoss;
}
