import { WORKER } from "@/config/constants";
import { db, pool } from "@/server/db/client";
import { WORKER_PROCESS, heartbeatAgeSeconds } from "@/server/system/heartbeat";

/** Container health check for the worker: healthy while its heartbeat is fresh. */
async function check(): Promise<void> {
  const age = await heartbeatAgeSeconds(db(), WORKER_PROCESS);
  await pool().end();
  if (age === null || age > WORKER.heartbeatStaleSeconds) {
    console.error(`unhealthy: heartbeat age ${age ?? "none"}`);
    process.exit(1);
  }
  console.log(`healthy: heartbeat ${Math.round(age)} s ago`);
  process.exit(0);
}

check().catch((error) => {
  console.error("unhealthy:", error instanceof Error ? error.message : error);
  process.exit(1);
});
