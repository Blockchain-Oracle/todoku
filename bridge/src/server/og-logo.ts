import "server-only";

import { readFile } from "node:fs/promises";
import path from "node:path";

/**
 * A logo as a data URL for a share image (next/og renders PNG and JPEG, not WebP): a local /public file is read from
 * disk, a remote one fetched once and kept in memory. Null when it can't be read, so the image still renders.
 */
const cache = new Map<string, string | null>();

export async function ogLogo(src: string | undefined): Promise<string | null> {
  if (!src) return null;
  const local = src.startsWith("/") ? src.replace(/\.webp$/, ".png") : null;
  const key = local ?? src;
  if (cache.has(key)) return cache.get(key)!;
  let url: string | null = null;
  try {
    if (local) {
      const bytes = await readFile(path.join(process.cwd(), "public", local));
      url = `data:image/png;base64,${bytes.toString("base64")}`;
    } else {
      const response = await fetch(src, { signal: AbortSignal.timeout(5_000) });
      const type = response.headers.get("content-type") ?? "";
      if (response.ok && /png|jpe?g/.test(type)) url = `data:${type.split(";")[0]};base64,${Buffer.from(await response.arrayBuffer()).toString("base64")}`;
    }
  } catch {
    url = null;
  }
  cache.set(key, url);
  return url;
}
