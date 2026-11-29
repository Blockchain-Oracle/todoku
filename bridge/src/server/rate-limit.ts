/**
 * A fixed-window counter per key, in memory. Each environment runs one web container, so one process sees every
 * request; a restart only forgets the current minute.
 */

type Windows = Map<string, { start: number; count: number; windowMs: number }>;
const globals = globalThis as unknown as { __bridgeRateWindows?: Windows };
const windows: Windows = (globals.__bridgeRateWindows ??= new Map());

export function rateLimit(key: string, limit: number, windowMs: number): { ok: true } | { ok: false; retryAfterSeconds: number } {
  const now = Date.now();
  const current = windows.get(key);
  if (!current || now - current.start >= windowMs) {
    windows.set(key, { start: now, count: 1, windowMs });
    if (windows.size > 10_000) {
      for (const [k, w] of windows) if (now - w.start >= w.windowMs) windows.delete(k);
    }
    return { ok: true };
  }
  if (current.count >= limit) {
    return { ok: false, retryAfterSeconds: Math.ceil((current.start + windowMs - now) / 1000) };
  }
  current.count += 1;
  return { ok: true };
}

/**
 * The visitor's address as Coolify's proxy (Traefik) sees it: `X-Real-Ip` (set by Traefik from the connection),
 * else the last `X-Forwarded-For` hop (the one our proxy added; earlier hops are whatever the client sent).
 * IPv6 visitors are counted per /64, since one connection usually owns the whole block.
 */
export function clientIp(request: Request): string {
  const real = request.headers.get("x-real-ip")?.trim();
  const forwarded = request.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim();
  const ip = real || forwarded || "unknown";
  if (!ip.includes(":")) return ip;
  return `${ip.split(":").slice(0, 4).join(":")}::/64`;
}
