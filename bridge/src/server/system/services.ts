import "server-only";

/**
 * Is each outside service answering right now? Relay (its keyless chain list) and QIEDEX (its own health report,
 * with how far its indexer lags). Read at most every 30 s; a slow or failed answer counts as down.
 */

export interface ServicesHealth {
  relay: boolean;
  qiedex: boolean;
  checkedAt: number;
}

const TTL_MS = 30_000;
const QIEDEX_MAX_LAG_S = 600;
let memo: ServicesHealth | null = null;

async function ok(url: string, check?: (body: unknown) => boolean): Promise<boolean> {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(5_000), cache: "no-store" });
    if (!response.ok) return false;
    return check ? check(await response.json()) : true;
  } catch {
    return false;
  }
}

export async function servicesHealth(): Promise<ServicesHealth> {
  if (memo && Date.now() - memo.checkedAt < TTL_MS) return memo;
  const [relay, qiedex] = await Promise.all([
    ok("https://api.relay.link/chains"),
    ok("https://api.dex.qie.digital/health", (b) => {
      const body = b as { ok?: boolean; lagSeconds?: number };
      return Boolean(body.ok) && (body.lagSeconds ?? 0) < QIEDEX_MAX_LAG_S;
    }),
  ]);
  memo = { relay, qiedex, checkedAt: Date.now() };
  return memo;
}
