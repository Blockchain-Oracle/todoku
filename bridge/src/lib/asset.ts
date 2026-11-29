/**
 * Where the bridge's own images live. On the site it's the site itself (paths stay relative); inside an AI chat's
 * card the page sits in the chat app's sandbox, so the card sets this to the bridge's origin before drawing.
 */
let base = "";

export function setAssetBase(origin: string): void {
  base = origin.replace(/\/$/, "");
}

/** A site path ("/tokens/qie.webp") on the bridge's origin when drawn elsewhere; any full URL as it is. */
export function assetUrl(src: string): string;
export function assetUrl(src: string | undefined): string | undefined;
export function assetUrl(src: string | undefined): string | undefined {
  return src && base && src.startsWith("/") && !src.startsWith("//") ? `${base}${src}` : src;
}
