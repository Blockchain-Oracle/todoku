import { sql } from "drizzle-orm";
import { connection } from "next/server";

import { WORKER } from "@/config/constants";
import { serverEnv } from "@/config/env";
import { db } from "@/server/db/client";
import { WORKER_PROCESS, heartbeatAgeSeconds } from "@/server/system/heartbeat";

/**
 * Readiness: 200 when the database answers. The worker's state is reported but does not fail the
 * web container, so a worker restart never takes the site out of routing.
 */
export async function GET(): Promise<Response> {
  await connection();
  const env = serverEnv();
  try {
    await db().execute(sql`select 1`);
    const age = await heartbeatAgeSeconds(db(), WORKER_PROCESS);
    return Response.json({
      ok: true,
      env: env.APP_ENV,
      db: "ok",
      worker: {
        healthy: age !== null && age <= WORKER.heartbeatStaleSeconds,
        heartbeatAgeSeconds: age === null ? null : Math.round(age),
      },
    });
  } catch (error) {
    console.error("[health] database check failed", error);
    return Response.json({ ok: false, env: env.APP_ENV, db: "error" }, { status: 503 });
  }
}
