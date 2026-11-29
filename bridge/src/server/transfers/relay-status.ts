import "server-only";

import { z } from "zod";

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
