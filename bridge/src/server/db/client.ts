import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

import { DB } from "@/config/constants";
import { serverEnv } from "@/config/env";

import * as schema from "./schema";

export type Database = NodePgDatabase<typeof schema>;

type DbGlobals = { __bridgePool?: Pool; __bridgeDb?: Database };
const globals = globalThis as unknown as DbGlobals;

const isWorker = () => process.env.BRIDGE_PROCESS === "bridge-worker";

/** One pool per process (the dev server reloads modules, so the pool lives on globalThis). Pattern: Todoku. */
export function pool(): Pool {
  if (!globals.__bridgePool) {
    globals.__bridgePool = new Pool({
      connectionString: serverEnv().DATABASE_URL,
      max: isWorker() ? DB.workerPoolMax : DB.webPoolMax,
      application_name: process.env.BRIDGE_PROCESS ?? "bridge-web",
    });
  }
  return globals.__bridgePool;
}

export function db(): Database {
  if (!globals.__bridgeDb) globals.__bridgeDb = drizzle({ client: pool(), schema });
  return globals.__bridgeDb;
}
