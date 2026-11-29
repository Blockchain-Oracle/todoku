import { jsonb, pgTable, text, timestamp } from "drizzle-orm/pg-core";

/** One row per long-running process (the worker), refreshed every WORKER.heartbeatIntervalMs. */
export const systemHeartbeat = pgTable("system_heartbeat", {
  process: text("process").primaryKey(),
  beatAt: timestamp("beat_at", { withTimezone: true }).notNull().defaultNow(),
  detail: jsonb("detail").$type<Record<string, unknown>>().notNull().default({}),
});
