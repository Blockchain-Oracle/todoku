import "server-only";

import { and, count, eq } from "drizzle-orm";

import { serverEnv } from "@/config/env";
import { findChain } from "@/engine/chains";
import { db } from "@/server/db/client";
import { transfers } from "@/server/db/schema";

import { coverLow, systemStatus } from "./status";

/**
 * Ops alerts to Todoku's Telegram ops chat (revamp A10), send-only through Todoku's bot: a fee-cover wallet running
 * low, a transfer stalled on QIE's bridge, a router down, the BNB Chain lane paused. Each alert repeats at most every
 * six hours, so the chat stays readable. Off when the bot token or chat id isn't set.
 */

const REPEAT_MS = 6 * 60 * 60_000;
const sent = new Map<string, number>();

async function send(key: string, text: string): Promise<void> {
  const env = serverEnv();
  if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_OPS_CHAT_ID) return;
  if (Date.now() - (sent.get(key) ?? 0) < REPEAT_MS) return;
  sent.set(key, Date.now());
  await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ chat_id: env.TELEGRAM_OPS_CHAT_ID, text: `Todoku Bridge · ${text}`, disable_web_page_preview: true }),
    signal: AbortSignal.timeout(8_000),
  }).catch((error: unknown) => console.warn("[alerts] telegram", error instanceof Error ? error.message : error));
}

/** One pass over everything the bridge depends on; the worker runs it every few minutes. */
export async function checkAndAlert(): Promise<void> {
  const s = await systemStatus();
  for (const c of s.covers) {
    if (coverLow(c)) await send(`cover:${c.chainId}`, `fee cover on ${findChain(c.chainId)?.name} is low: ${c.balance ?? "?"} ${c.symbol} (about ${c.coversLeft} covers). Top up at bridge.todokupay.xyz/status`);
  }
  if (!s.services.relay) await send("relay", "Relay isn't answering: routes into and out of QIE are paused");
  if (!s.services.qiedex) await send("qiedex", "QIEDEX isn't answering or its pools are behind: swaps on QIE wait");
  if (s.lanes.bsc.paused) await send("bsc-paused", "QIE's BNB Chain lane is paused");
  const [stalled] = await db().select({ n: count() }).from(transfers).where(and(eq(transfers.state, "stalled")));
  if (stalled.n > 0) await send("stalled", `${stalled.n} transfer(s) stalled on QIE's bridge (burned, no release yet)`);
}
