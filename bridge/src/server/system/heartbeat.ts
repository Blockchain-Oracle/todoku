import { eq, sql } from "drizzle-orm";

import type { Database } from "@/server/db/client";
import { systemHeartbeat } from "@/server/db/schema";

export const WORKER_PROCESS = "worker" as const;

export async function writeHeartbeat(
  database: Database,
  process: string,
  detail: Record<string, unknown> = {},
): Promise<void> {
  await database
    .insert(systemHeartbeat)
    .values({ process, beatAt: sql`now()`, detail })
    .onConflictDoUpdate({
      target: systemHeartbeat.process,
      set: { beatAt: sql`now()`, detail },
    });
}

/** Seconds since the process last beat, or null when it never has. */
export async function heartbeatAgeSeconds(database: Database, process: string): Promise<number | null> {
  const rows = await database
    .select({ age: sql<number>`extract(epoch from (now() - ${systemHeartbeat.beatAt}))::float8` })
    .from(systemHeartbeat)
    .where(eq(systemHeartbeat.process, process))
    .limit(1);
  return rows[0]?.age ?? null;
}
