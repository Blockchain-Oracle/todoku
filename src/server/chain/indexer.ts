import { eq } from "drizzle-orm";
import { getAddress } from "viem";

import { CHAIN } from "@/config/constants";
import { serverEnv } from "@/config/env";
import { db, pool } from "@/server/db/client";
import { chainCursors } from "@/server/db/schema";

import { pinnedClient } from "./client";
import { decodeEscrowLogs, processPendingEvents, storeEvents } from "./escrow-events";
import { activeRpcUrls } from "./network";

/**
 * The escrow indexer: every few seconds, read the next window of blocks (≤ 9,000, under the 10,000-block getLogs
 * limit) from one node, store the escrow's events and the cursor in one transaction, then process the events.
 * QIE has single-block finality (CometBFT), so a changed block hash means a misbehaving node, not a reorg: the
 * cursor steps back and the window is read again (events are idempotent).
 */

const LOCK_KEY = 0x70d0_0001; // pg advisory lock: one indexer across worker replicas
const REWIND_BLOCKS = 100n;

let nodeIndex = 0;

function nextNode(): string {
  const urls = activeRpcUrls();
  const url = urls[nodeIndex % urls.length];
  nodeIndex++;
  return url;
}

export interface TickResult {
  from: bigint;
  to: bigint;
  head: bigint;
  stored: number;
  processed: number;
}

export async function indexerTick(): Promise<TickResult | null> {
  const env = serverEnv();
  if (!env.ESCROW_ADDRESS) return null;
  const escrow = getAddress(env.ESCROW_ADDRESS).toLowerCase();
  const key = `escrow:${escrow}`;
  const client = pinnedClient(nextNode());

  const [cursor] = await db().select().from(chainCursors).where(eq(chainCursors.key, key)).limit(1);
  const head = await client.getBlockNumber();
  let last = cursor ? cursor.blockNumber : (env.ESCROW_DEPLOY_BLOCK ?? 1n) - 1n;

  if (cursor?.blockHash) {
    const block = await client.getBlock({ blockNumber: cursor.blockNumber }).catch(() => null);
    if (block && block.hash !== cursor.blockHash) {
      console.error(`[indexer] block ${cursor.blockNumber} hash changed on this node; rewinding ${REWIND_BLOCKS} blocks`);
      last = cursor.blockNumber > REWIND_BLOCKS ? cursor.blockNumber - REWIND_BLOCKS : 0n;
    }
  }

  const from = last + 1n;
  if (from > head) return { from, to: last, head, stored: 0, processed: await processPendingEvents() };
  const window = BigInt(CHAIN.logWindowBlocks);
  const to = from + window - 1n < head ? from + window - 1n : head;

  const [logs, toBlock] = await Promise.all([
    client.getLogs({ address: getAddress(escrow), fromBlock: from, toBlock: to }),
    client.getBlock({ blockNumber: to }),
  ]);
  const events = decodeEscrowLogs(logs, escrow);

  let stored = 0;
  await db().transaction(async (tx) => {
    stored = await storeEvents(events, tx);
    await tx
      .insert(chainCursors)
      .values({ key, blockNumber: to, blockHash: toBlock.hash })
      .onConflictDoUpdate({ target: chainCursors.key, set: { blockNumber: to, blockHash: toBlock.hash, updatedAt: new Date() } });
  });

  return { from, to, head, stored, processed: await processPendingEvents() };
}

/** Runs the indexer until `signal` aborts. Catching up runs back to back; at the head it waits a block or so. */
export function startIndexer(signal: AbortSignal): Promise<void> {
  return (async () => {
    while (!signal.aborted) {
      let caughtUp = true;
      const conn = await pool().connect();
      try {
        const { rows } = await conn.query<{ locked: boolean }>("select pg_try_advisory_lock($1) as locked", [LOCK_KEY]);
        if (rows[0]?.locked) {
          try {
            const result = await indexerTick();
            if (result && result.to < result.head) caughtUp = false;
            if (result && (result.stored > 0 || result.processed > 0)) {
              console.log(
                `[indexer] blocks ${result.from}–${result.to} of ${result.head}: ${result.stored} new events, ${result.processed} processed`,
              );
            }
          } finally {
            await conn.query("select pg_advisory_unlock($1)", [LOCK_KEY]);
          }
        }
      } catch (error) {
        console.error("[indexer] tick failed", error instanceof Error ? error.message : error);
      } finally {
        conn.release();
      }
      if (caughtUp) await new Promise((resolve) => setTimeout(resolve, CHAIN.indexerIntervalMs));
    }
  })();
}
