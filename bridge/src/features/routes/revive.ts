import type { Route } from "@/engine/route";

/** Amounts come back as decimal strings (bigint-safe JSON); restore them. */
export function reviveRoute(r: Route): Route {
  return { ...r, qieOut: BigInt(r.qieOut as unknown as string), qieOutMin: BigInt(r.qieOutMin as unknown as string), gasTopup: r.gasTopup ? { ...r.gasTopup, amount: BigInt(r.gasTopup.amount as unknown as string) } : null };
}
