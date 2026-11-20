import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { ORDER_STATUSES, TRANSITIONS } from "./machine";

/** The database trigger must allow exactly the transitions the TypeScript state machine allows. */
describe("order state guard migration", () => {
  it("matches the TypeScript transition table", () => {
    const sqlPath = fileURLToPath(new URL("../../../drizzle/0002_order_state_guard.sql", import.meta.url));
    const sql = readFileSync(sqlPath, "utf8");
    const block = sql.split("todoku:transitions:start")[1]?.split("todoku:transitions:end")[0] ?? "";
    const fromSql = [...block.matchAll(/\('([a-z_]+)',\s*'([a-z_]+)'\)/g)].map((m) => `${m[1]}->${m[2]}`).sort();

    const fromTs = ORDER_STATUSES.flatMap((from) => TRANSITIONS[from].map((to) => `${from}->${to}`)).sort();
    expect(fromSql).toEqual(fromTs);
  });
});
