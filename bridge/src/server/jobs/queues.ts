import "server-only";

import type { PgBoss } from "pg-boss";

import { createBoss } from "./boss";

/** Queues the worker runs. The web app only sends. */
export const QUEUES = { drip: "drip" } as const;

export interface DripJob {
  dripId: number;
}

type BossGlobals = { __bridgeWebBoss?: Promise<PgBoss> };
const globals = globalThis as unknown as BossGlobals;

export async function ensureQueues(boss: PgBoss): Promise<void> {
  for (const name of Object.values(QUEUES)) await boss.createQueue(name).catch(() => undefined);
}

/** The web app's send-only pg-boss, started once per process. */
function webBoss(): Promise<PgBoss> {
  if (!globals.__bridgeWebBoss) {
    const boss = createBoss("web");
    globals.__bridgeWebBoss = boss.start().then(async () => {
      await ensureQueues(boss);
      return boss;
    });
  }
  return globals.__bridgeWebBoss;
}

export async function enqueueDrip(job: DripJob): Promise<void> {
  const boss = await webBoss();
  await boss.send(QUEUES.drip, job, { retryLimit: 3, retryDelay: 15, singletonKey: `drip:${job.dripId}` });
}
