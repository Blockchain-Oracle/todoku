import { sql } from "drizzle-orm";
import { connection } from "next/server";

import { WORKER } from "@/config/constants";
import { db } from "@/server/db/client";
import { WORKER_PROCESS, heartbeatAgeSeconds } from "@/server/system/heartbeat";

/** Readiness: 200 when the database answers. The worker's state is reported but never fails the web container. */
export async function GET(): Promise<Response> {
  await connection();
  try {
    await db().execute(sql`select 1`);
    const age = await heartbeatAgeSeconds(db(), WORKER_PROCESS);
    return Response.json({
      ok: true,
      db: "ok",
      worker: {
        healthy: age !== null && age <= WORKER.heartbeatStaleSeconds,
        heartbeatAgeSeconds: age === null ? null : Math.round(age),
      },
    });
  } catch (error) {
    console.error("[health] database check failed", error);
    return Response.json({ ok: false, db: "error" }, { status: 503 });
  }
}
