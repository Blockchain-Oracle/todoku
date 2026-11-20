import { jsonb, pgTable, text, timestamp } from "drizzle-orm/pg-core";

/**
 * S00 foundation tables. The order engine schema arrives in S02.
 */

/** Liveness rows written by long-running processes (the worker). */
export const systemHeartbeat = pgTable("system_heartbeat", {
  process: text("process").primaryKey(),
  beatAt: timestamp("beat_at", { withTimezone: true }).notNull().defaultNow(),
  detail: jsonb("detail"),
});

/** Operator-tunable settings, seeded from src/config/constants.ts. */
export const appConfig = pgTable("app_config", {
  key: text("key").primaryKey(),
  value: jsonb("value").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});
