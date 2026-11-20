import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

import { serverEnv } from "@/config/env";

import * as schema from "./schema";

export type Database = NodePgDatabase<typeof schema>;

type DbGlobals = { __todokuPool?: Pool; __todokuDb?: Database };
const globals = globalThis as unknown as DbGlobals;

/** One pool per process (the Next.js dev server reloads modules, so the pool lives on globalThis). */
export function pool(): Pool {
  if (!globals.__todokuPool) {
    globals.__todokuPool = new Pool({
      connectionString: serverEnv().DATABASE_URL,
      max: 10,
      application_name: process.env.TODOKU_PROCESS ?? "todoku-web",
    });
  }
  return globals.__todokuPool;
}

export function db(): Database {
  if (!globals.__todokuDb) {
    globals.__todokuDb = drizzle({ client: pool(), schema });
  }
  return globals.__todokuDb;
}
