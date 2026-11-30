import "server-only";

import { z } from "zod";

import { serverEnv } from "@/config/env";
import { rateLimit } from "@/server/rate-limit";

/** Relay's request status (keyless). `success` is real only with the fill tx; `failure` is not final; `unknown` happens (09 §0). */
const schema = z.object({
  status: z.string(),
  inTxHashes: z.array(z.string()).nullish(),
  txHashes: z.array(z.string()).nullish(),
});

export type RelayStatus = { state: "waiting" | "pending" | "filled" | "refunded" | "failure" | "unknown"; fillTx?: string; refundTx?: string; inTx?: string };

export async function relayStatus(requestId: string): Promise<RelayStatus> {
  const response = await fetch(`https://api.relay.link/intents/status/v3?requestId=${requestId}`, { signal: AbortSignal.timeout(6_000), cache: "no-store" });
  if (!response.ok) return { state: "unknown" };
  const s = schema.parse(await response.json());
  const dest = s.txHashes?.[0];
  const inTx = s.inTxHashes?.[0];
  if (s.status === "success") return dest ? { state: "filled", fillTx: dest, inTx } : { state: "pending", inTx };
  if (s.status === "refund") return { state: "refunded", refundTx: dest, inTx };
  if (s.status === "failure") return { state: "failure", inTx };
  if (s.status === "waiting" || s.status === "pending" || s.status === "submitted" || s.status === "delayed") return { state: s.status === "waiting" ? "waiting" : "pending", inTx };
  return { state: "unknown", inTx };
}

const byAddress = z.object({
  requests: z.array(
    z.object({
      id: z.string(),
      status: z.string(),
      data: z.object({ inTxs: z.array(z.object({ hash: z.string() })).nullish(), outTxs: z.array(z.object({ hash: z.string() })).nullish() }).nullish(),
    }),
  ),
});

/**
 * A backstop for a deposit address whose quote request reads "waiting". Relay: the quote's request "tracks the first
 * deposit" (each transfer here gets a fresh address and one deposit), and an address's requests are listed by
 * /requests/v3 (needs the API key, which allows one call a minute on /requests): asked at most that often, across all.
 */
export async function relayByDepositAddress(address: string): Promise<(RelayStatus & { requestId: string }) | null> {
  const key = serverEnv().RELAY_API_KEY;
  if (!key || !rateLimit("relay:requests-v3", 1, 60_000).ok) return null;
  const response = await fetch(`https://api.relay.link/requests/v3?depositAddress=${encodeURIComponent(address)}&sortBy=updatedAt&sortDirection=desc&limit=5`, {
    headers: { "x-api-key": key },
    signal: AbortSignal.timeout(6_000),
    cache: "no-store",
  });
  if (!response.ok) return null;
  const r = byAddress.parse(await response.json()).requests[0];
  if (!r) return null;
  const inTx = r.data?.inTxs?.[0]?.hash;
  const dest = r.data?.outTxs?.[0]?.hash;
  const state: RelayStatus["state"] =
    r.status === "success" ? (dest ? "filled" : "pending") : r.status === "refund" ? "refunded" : r.status === "failure" ? "failure" : r.status === "waiting" ? "waiting" : "pending";
  return { requestId: r.id, state, inTx, ...(state === "filled" ? { fillTx: dest } : state === "refunded" ? { refundTx: dest } : {}) };
}
