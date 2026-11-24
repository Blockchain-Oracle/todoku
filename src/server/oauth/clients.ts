import { randomBytes } from "node:crypto";

import { eq } from "drizzle-orm";

import { OAUTH } from "@/config/constants";
import { db } from "@/server/db/client";
import { oauthClients } from "@/server/db/schema";

/**
 * Who is asking to sign in. Big AI apps publish a Client ID Metadata Document (the client id is its URL); we fetch it
 * only from hosts we trust, and keep a copy. Others can register (RFC 7591) and are shown as unverified.
 */

export interface OAuthClient {
  clientId: string;
  kind: "cimd" | "dcr";
  name: string | null;
  redirectUris: string[];
}

const LOOPBACK = new Set(["127.0.0.1", "[::1]", "localhost"]);

/** The trusted company a host belongs to (exact hosts only: user-written subdomains don't count). */
function hostGroup(hostname: string): readonly string[] | null {
  const groups: readonly (readonly string[])[] = OAUTH.cimdHostGroups;
  return groups.find((group) => group.includes(hostname)) ?? null;
}

function isLoopback(url: URL): boolean {
  return url.protocol === "http:" && LOOPBACK.has(url.hostname);
}

/** A self-given app name, with nothing that could make it pose as a checked one: no brackets, no direction tricks. */
function cleanName(value: unknown, fallback: string): string {
  const name = typeof value === "string" ? value.replace(/[\u0000-\u001f\u200e\u200f\u202a-\u202e\u2066-\u2069<>()[\]{}]/g, "").replace(/\s+/g, " ").trim() : "";
  return (name || fallback).slice(0, 40);
}

function validRedirect(uri: string): boolean {
  if (uri.length > 500) return false;
  try {
    const url = new URL(uri);
    if (url.hash || url.username || url.password) return false;
    return url.protocol === "https:" || isLoopback(url);
  } catch {
    return false;
  }
}

/** Reads at most `max` bytes of a response body; null if it is longer. */
async function readCapped(response: Response, max: number): Promise<string | null> {
  const reader = response.body?.getReader();
  if (!reader) return null;
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(value);
  }
  return new TextDecoder().decode(Buffer.concat(chunks));
}

/** Fetches a client metadata document the careful way: trusted hosts, no redirects, small, quick. */
async function fetchCimd(clientId: string): Promise<OAuthClient | null> {
  let url: URL;
  try {
    url = new URL(clientId);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.pathname === "/" || url.hash || url.username || url.password || url.port) return null;
  const group = hostGroup(url.hostname);
  if (!group) return null;
  const response = await fetch(url, {
    redirect: "manual",
    headers: { accept: "application/json" },
    signal: AbortSignal.timeout(OAUTH.cimdTimeoutMs),
  }).catch(() => null);
  if (!response || response.status !== 200 || !(response.headers.get("content-type") ?? "").includes("application/json")) return null;
  const text = await readCapped(response, OAUTH.cimdMaxBytes).catch(() => null);
  if (!text) return null;
  let doc: Record<string, unknown>;
  try {
    doc = JSON.parse(text);
  } catch {
    return null;
  }
  if (doc.client_id !== clientId || "client_secret" in doc) return null;
  const redirects = Array.isArray(doc.redirect_uris) ? doc.redirect_uris.filter((u): u is string => typeof u === "string") : [];
  if (redirects.length === 0 || !redirects.every(validRedirect)) return null;
  // Codes only ever go back to the same company's sites or to the user's own computer: a document someone managed to
  // publish on a trusted site still can't send a code anywhere else.
  if (!redirects.every((uri) => isLoopback(new URL(uri)) || group.includes(new URL(uri).hostname))) return null;
  // We only run public clients (PKCE, no secret).
  const methods = Array.isArray(doc.token_endpoint_auth_methods_supported)
    ? doc.token_endpoint_auth_methods_supported
    : [typeof doc.token_endpoint_auth_method === "string" ? doc.token_endpoint_auth_method : "none"];
  if (!methods.includes("none")) return null;
  return { clientId, kind: "cimd", name: cleanName(doc.client_name, url.hostname), redirectUris: redirects };
}

export async function resolveClient(clientId: string): Promise<OAuthClient | null> {
  if (!clientId || clientId.length > 512) return null;
  const [row] = await db().select().from(oauthClients).where(eq(oauthClients.clientId, clientId)).limit(1);
  if (row?.kind === "dcr") return { clientId, kind: "dcr", name: row.name, redirectUris: row.redirectUris };
  if (!clientId.startsWith("https://")) return null;
  const fresh = row?.fetchedAt && Date.now() - row.fetchedAt.getTime() < OAUTH.cimdCacheSeconds * 1000;
  if (row && fresh) return { clientId, kind: "cimd", name: row.name, redirectUris: row.redirectUris };
  const fetched = await fetchCimd(clientId);
  if (!fetched) return row ? { clientId, kind: "cimd", name: row.name, redirectUris: row.redirectUris } : null;
  await db()
    .insert(oauthClients)
    .values({ clientId, kind: "cimd", name: fetched.name, redirectUris: fetched.redirectUris, fetchedAt: new Date() })
    .onConflictDoUpdate({
      target: oauthClients.clientId,
      set: { name: fetched.name, redirectUris: fetched.redirectUris, fetchedAt: new Date() },
    });
  return fetched;
}

/** Exact match, except that a loopback address (an app on the user's own computer) may use any port. */
export function redirectAllowed(client: OAuthClient, requested: string): boolean {
  if (client.redirectUris.includes(requested)) return true;
  let r: URL;
  try {
    r = new URL(requested);
  } catch {
    return false;
  }
  if (!isLoopback(r)) return false;
  return client.redirectUris.some((uri) => {
    try {
      const x = new URL(uri);
      return x.protocol === r.protocol && x.hostname === r.hostname && x.pathname === r.pathname && x.search === r.search;
    } catch {
      return false;
    }
  });
}

/** "Claude (claude.ai)": the name the app gives itself, then the host we actually checked. */
export function clientLabel(client: OAuthClient): string {
  if (client.kind === "cimd") {
    const host = new URL(client.clientId).hostname.replace(/^www\./, "");
    return `${client.name ?? host} (${host})`;
  }
  return `${client.name ?? "An app"} (unverified)`;
}

/** RFC 7591 registration, for apps that don't publish a metadata document. Public clients only. */
export async function registerClient(body: Record<string, unknown>): Promise<
  { ok: true; client: OAuthClient } | { ok: false; error: string; description: string }
> {
  const redirects = Array.isArray(body.redirect_uris) ? body.redirect_uris.filter((u): u is string => typeof u === "string") : [];
  if (redirects.length === 0 || redirects.length > 5 || !redirects.every(validRedirect)) {
    return { ok: false, error: "invalid_redirect_uri", description: "redirect_uris must be https, or http on localhost" };
  }
  const method = body.token_endpoint_auth_method ?? "none";
  if (method !== "none") {
    return { ok: false, error: "invalid_client_metadata", description: "Only public clients (token_endpoint_auth_method none) are supported" };
  }
  const client: OAuthClient = {
    clientId: `dcr_${randomBytes(18).toString("base64url")}`,
    kind: "dcr",
    name: cleanName(body.client_name, "An app"),
    redirectUris: redirects,
  };
  await db().insert(oauthClients).values({ clientId: client.clientId, kind: "dcr", name: client.name, redirectUris: redirects });
  return { ok: true, client };
}
