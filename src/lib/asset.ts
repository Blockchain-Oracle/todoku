/**
 * Where Todoku's own images live. On the site it's the site itself (paths stay relative); inside an AI chat's card
 * the page sits in the chat app's sandbox, so the card sets this to Todoku's origin before drawing.
 */
let base = "";

export function setAssetBase(origin: string): void {
  base = origin.replace(/\/$/, "");
}

/** A site path ("/logos/mtn.png") on Todoku's origin when drawn elsewhere; any full URL as it is. */
export function assetUrl(src: string): string {
  return base && src.startsWith("/") && !src.startsWith("//") ? `${base}${src}` : src;
}
