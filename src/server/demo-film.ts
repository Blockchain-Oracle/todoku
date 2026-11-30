import { cacheLife } from "next/cache";

import { FILM_CHECK, filmOembedUrl } from "@/config/demo";

/**
 * Whether the demo film can play in an embed right now, so /demo never shows YouTube's "Video unavailable" box: a
 * private, removed or embed-disabled video gets the cover instead. One answer is reused for five minutes. When
 * YouTube can't be asked (a timeout, a rate limit, no network), the answer says nothing about the video, so the
 * player stays.
 */
export async function filmPlayable(id: string): Promise<boolean> {
  "use cache";
  cacheLife({ stale: 60, revalidate: FILM_CHECK.ttlSeconds, expire: 3_600 });

  try {
    const res = await fetch(filmOembedUrl(id), { signal: AbortSignal.timeout(FILM_CHECK.timeoutMs) });
    return !FILM_CHECK.unavailable.has(res.status);
  } catch {
    return true;
  }
}
