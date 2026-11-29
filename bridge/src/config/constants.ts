/**
 * Every timing, limit and threshold in one place (no magic numbers in features).
 * Sources are cited per value; research files live in context/bridge/.
 */

export const WORKER = {
  heartbeatIntervalMs: 30_000,
  /** The worker is unhealthy when its last beat is older than this. */
  heartbeatStaleSeconds: 180,
} as const;

export const DB = {
  /** Todoku's four processes share the same Postgres (max_connections 100), so the bridge stays small. */
  webPoolMax: 5,
  workerPoolMax: 5,
  bossPoolMax: 3,
} as const;

export const RPC = {
  /** QIE RPCs answer in well under a second; fail over fast (Todoku's client waits 15 s). */
  qieTimeoutMs: 4_000,
  otherTimeoutMs: 8_000,
} as const;

export const QUOTE = {
  /** A quote's own transactions are sent only while this fresh; older ones are priced again first (B3). */
  freshMs: 60_000,
} as const;
