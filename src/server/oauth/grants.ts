import { createHash, randomBytes } from "node:crypto";

import { OAuthError, OAuthErrorCode, type OAuthTokenVerifier } from "@modelcontextprotocol/server";
import { and, desc, eq, gt, isNull, lt, notExists, or } from "drizzle-orm";
import { type Address, type Hex, getAddress, isAddressEqual, recoverMessageAddress } from "viem";
import { createSiweMessage } from "viem/siwe";

import { OAUTH } from "@/config/constants";
import { appChain } from "@/lib/network";
import { db } from "@/server/db/client";
import { oauthClients, oauthGrants, oauthRequests, oauthTokens } from "@/server/db/schema";

import { issuer, mcpResource } from "./config";

/**
 * Sign-in requests, codes, grants and tokens. Secrets are 256-bit random values with a readable prefix, and only
 * their SHA-256 is stored. A token never moves money: it lets an AI app read one wallet's orders and saved numbers.
 */

export const newSecret = (prefix: "tdk_at" | "tdk_rt" | "tdk_code") => `${prefix}_${randomBytes(32).toString("base64url")}`;
export const hashSecret = (secret: string) => createHash("sha256").update(secret).digest("hex");
const pkceS256 = (verifier: string) => createHash("sha256").update(verifier).digest("base64url");

// ── Sign-in requests ──

export interface NewRequest {
  clientId: string;
  clientLabel: string;
  redirectUri: string;
  state: string | null;
  codeChallenge: string;
  scopes: string[];
}

export async function createRequest(input: NewRequest): Promise<string> {
  const [row] = await db()
    .insert(oauthRequests)
    .values({
      ...input,
      resource: mcpResource().href,
      nonce: randomBytes(16).toString("hex"),
      expiresAt: new Date(Date.now() + OAUTH.requestTtlSeconds * 1000),
    })
    .returning({ id: oauthRequests.id });
  return row.id;
}

export async function pendingRequest(id: string) {
  const [row] = await db()
    .select()
    .from(oauthRequests)
    .where(and(eq(oauthRequests.id, id), isNull(oauthRequests.approvedAt), gt(oauthRequests.expiresAt, new Date())))
    .limit(1);
  return row ?? null;
}

/** The exact message the wallet signs: it names Todoku, the app, this request, and says it can't move money. */
export async function messageFor(requestId: string, address: Address): Promise<string | null> {
  const request = await pendingRequest(requestId);
  if (!request) return null;
  const message = createSiweMessage({
    domain: new URL(issuer()).host,
    address,
    statement: `Connect ${request.clientLabel} to Todoku. It can see this wallet's orders and saved numbers and make pay links. It cannot move money: every payment still needs your signature.`,
    uri: `${issuer()}/oauth/authorize`,
    version: "1",
    chainId: appChain.id,
    nonce: request.nonce,
    issuedAt: new Date(),
    expirationTime: request.expiresAt,
    requestId: request.id,
    // SIWE resources must be URIs: a metadata-document app is its URL; a registered one gets a URN.
    resources: [request.clientId.startsWith("https://") ? request.clientId : `urn:todoku:oauth-client:${request.clientId}`, request.resource],
  });
  await db()
    .update(oauthRequests)
    .set({ wallet: getAddress(address), message })
    .where(and(eq(oauthRequests.id, requestId), isNull(oauthRequests.approvedAt)));
  return message;
}

/** Where the app's page should go after a sign-in decision: its redirect URI with the code (or error), state, iss. */
function redirectTo(request: { redirectUri: string; state: string | null }, params: Record<string, string>): string {
  const to = new URL(request.redirectUri);
  for (const [key, value] of Object.entries(params)) to.searchParams.set(key, value);
  if (request.state) to.searchParams.set("state", request.state);
  to.searchParams.set("iss", issuer());
  return to.href;
}

export async function approveRequest(
  requestId: string,
  signature: Hex,
): Promise<{ ok: true; redirect: string } | { ok: false; error: "expired" | "bad_signature" | "already_used" }> {
  const request = await pendingRequest(requestId);
  if (!request || !request.message || !request.wallet) return { ok: false, error: "expired" };
  const signer = await recoverMessageAddress({ message: request.message, signature }).catch(() => null);
  if (!signer || !isAddressEqual(signer, getAddress(request.wallet))) return { ok: false, error: "bad_signature" };
  const code = newSecret("tdk_code");
  const updated = await db()
    .update(oauthRequests)
    .set({ codeHash: hashSecret(code), approvedAt: new Date(), expiresAt: new Date(Date.now() + OAUTH.codeTtlSeconds * 1000) })
    .where(and(eq(oauthRequests.id, requestId), isNull(oauthRequests.approvedAt)))
    .returning({ id: oauthRequests.id });
  if (updated.length !== 1) return { ok: false, error: "already_used" };
  return { ok: true, redirect: redirectTo(request, { code }) };
}

export async function denyRequest(requestId: string): Promise<string | null> {
  const request = await pendingRequest(requestId);
  if (!request) return null;
  await db().update(oauthRequests).set({ expiresAt: new Date() }).where(eq(oauthRequests.id, requestId));
  return redirectTo(request, { error: "access_denied", error_description: "The wallet owner said no" });
}

/** For errors found after the app and its redirect are known good: send the error back to the app. */
export function errorRedirect(redirectUri: string, state: string | null, error: string, description: string): string {
  return redirectTo({ redirectUri, state }, { error, error_description: description });
}

// ── Tokens ──

type TokenResponse = { access_token: string; token_type: "Bearer"; expires_in: number; refresh_token: string; scope: string };

async function issueTokens(grantId: string, scopes: string[]): Promise<TokenResponse> {
  const access = newSecret("tdk_at");
  const refresh = newSecret("tdk_rt");
  const now = Date.now();
  await db()
    .insert(oauthTokens)
    .values([
      { tokenHash: hashSecret(access), grantId, kind: "access", expiresAt: new Date(now + OAUTH.accessTtlSeconds * 1000) },
      { tokenHash: hashSecret(refresh), grantId, kind: "refresh", expiresAt: new Date(now + OAUTH.refreshTtlSeconds * 1000) },
    ]);
  return { access_token: access, token_type: "Bearer", expires_in: OAUTH.accessTtlSeconds, refresh_token: refresh, scope: scopes.join(" ") };
}

export async function revokeGrant(grantId: string): Promise<void> {
  const now = new Date();
  await db().update(oauthGrants).set({ revokedAt: now }).where(and(eq(oauthGrants.id, grantId), isNull(oauthGrants.revokedAt)));
  await db().update(oauthTokens).set({ revokedAt: now }).where(and(eq(oauthTokens.grantId, grantId), isNull(oauthTokens.revokedAt)));
}

type Exchange = { ok: true; tokens: TokenResponse } | { ok: false; error: "invalid_grant" | "invalid_target" };

/** authorization_code: single use, bound to the app, its redirect, the PKCE verifier and our resource. */
export async function exchangeCode(input: {
  code: string;
  clientId: string;
  redirectUri: string;
  codeVerifier: string;
  resource: string | null;
}): Promise<Exchange> {
  const codeHash = hashSecret(input.code);
  const [request] = await db()
    .update(oauthRequests)
    .set({ usedAt: new Date() })
    .where(and(eq(oauthRequests.codeHash, codeHash), isNull(oauthRequests.usedAt)))
    .returning();
  if (!request) {
    // A code used twice may have leaked: end whatever it opened (RFC 6749 §4.1.2).
    const [used] = await db().select({ id: oauthRequests.id }).from(oauthRequests).where(eq(oauthRequests.codeHash, codeHash)).limit(1);
    if (used) {
      const [grant] = await db().select({ id: oauthGrants.id }).from(oauthGrants).where(eq(oauthGrants.requestId, used.id)).limit(1);
      if (grant) await revokeGrant(grant.id);
    }
    return { ok: false, error: "invalid_grant" };
  }
  if (input.resource !== null && input.resource.replace(/\/$/, "") !== request.resource.replace(/\/$/, "")) {
    return { ok: false, error: "invalid_target" };
  }
  const good =
    request.expiresAt.getTime() > Date.now() &&
    request.approvedAt !== null &&
    request.wallet !== null &&
    request.clientId === input.clientId &&
    request.redirectUri === input.redirectUri &&
    input.codeVerifier.length >= 43 &&
    pkceS256(input.codeVerifier) === request.codeChallenge;
  if (!good || !request.wallet) return { ok: false, error: "invalid_grant" };
  const [grant] = await db()
    .insert(oauthGrants)
    .values({
      wallet: getAddress(request.wallet),
      clientId: request.clientId,
      clientLabel: request.clientLabel,
      scopes: request.scopes,
      resource: request.resource,
      requestId: request.id,
    })
    .returning({ id: oauthGrants.id });
  return { ok: true, tokens: await issueTokens(grant.id, request.scopes) };
}

/** refresh_token: rotates every time; a refresh token seen twice ends the whole grant (RFC 9700 §4.14.2). */
export async function refreshTokens(input: { refreshToken: string; clientId: string | null }): Promise<Exchange> {
  const [row] = await db()
    .select({ token: oauthTokens, grant: oauthGrants })
    .from(oauthTokens)
    .innerJoin(oauthGrants, eq(oauthGrants.id, oauthTokens.grantId))
    .where(and(eq(oauthTokens.tokenHash, hashSecret(input.refreshToken)), eq(oauthTokens.kind, "refresh")))
    .limit(1);
  if (!row || row.token.revokedAt || row.grant.revokedAt || row.token.expiresAt.getTime() <= Date.now()) {
    return { ok: false, error: "invalid_grant" };
  }
  if (input.clientId !== null && input.clientId !== row.grant.clientId) return { ok: false, error: "invalid_grant" };
  const rotated = await db()
    .update(oauthTokens)
    .set({ rotatedAt: new Date() })
    .where(and(eq(oauthTokens.tokenHash, row.token.tokenHash), isNull(oauthTokens.rotatedAt)))
    .returning({ hash: oauthTokens.tokenHash });
  if (rotated.length !== 1) {
    // Two calls refreshing at once both present the same token; only a later reuse means it leaked.
    const [again] = await db().select({ rotatedAt: oauthTokens.rotatedAt }).from(oauthTokens).where(eq(oauthTokens.tokenHash, row.token.tokenHash)).limit(1);
    const race = again?.rotatedAt && Date.now() - again.rotatedAt.getTime() < OAUTH.refreshReuseGraceSeconds * 1000;
    if (!race) await revokeGrant(row.grant.id);
    return { ok: false, error: "invalid_grant" };
  }
  return { ok: true, tokens: await issueTokens(row.grant.id, row.grant.scopes) };
}

/** RFC 7009: revoking a refresh token ends the grant; revoking an access token ends that token. Unknown is fine. */
export async function revokeToken(token: string): Promise<void> {
  const [row] = await db().select().from(oauthTokens).where(eq(oauthTokens.tokenHash, hashSecret(token))).limit(1);
  if (!row) return;
  if (row.kind === "refresh") await revokeGrant(row.grantId);
  else await db().update(oauthTokens).set({ revokedAt: new Date() }).where(eq(oauthTokens.tokenHash, row.tokenHash));
}

/** Checks a bearer token for the MCP route; the wallet travels in `extra`. */
export const tokenVerifier: OAuthTokenVerifier = {
  async verifyAccessToken(token) {
    const [row] = await db()
      .select({ token: oauthTokens, grant: oauthGrants })
      .from(oauthTokens)
      .innerJoin(oauthGrants, eq(oauthGrants.id, oauthTokens.grantId))
      .where(
        and(
          eq(oauthTokens.tokenHash, hashSecret(token)),
          eq(oauthTokens.kind, "access"),
          isNull(oauthTokens.revokedAt),
          isNull(oauthGrants.revokedAt),
          gt(oauthTokens.expiresAt, new Date()),
        ),
      )
      .limit(1);
    if (!row) throw new OAuthError(OAuthErrorCode.InvalidToken, "This sign-in has ended. Connect Todoku again.");
    // Remember when the app was last used, at most once a minute.
    if (!row.grant.lastUsedAt || Date.now() - row.grant.lastUsedAt.getTime() > 60_000) {
      void db().update(oauthGrants).set({ lastUsedAt: new Date() }).where(eq(oauthGrants.id, row.grant.id)).catch(() => {});
    }
    return {
      token,
      clientId: row.grant.clientId,
      scopes: row.grant.scopes,
      expiresAt: Math.floor(row.token.expiresAt.getTime() / 1000),
      resource: new URL(row.grant.resource),
      extra: { wallet: getAddress(row.grant.wallet), grantId: row.grant.id },
    };
  },
};

// ── Connected apps (the account page) ──

export interface ConnectedApp {
  id: string;
  label: string;
  connectedAt: string;
  lastUsedAt: string | null;
}

export async function connectedApps(wallet: Address): Promise<ConnectedApp[]> {
  const rows = await db()
    .select()
    .from(oauthGrants)
    .where(and(eq(oauthGrants.wallet, getAddress(wallet)), isNull(oauthGrants.revokedAt)))
    .orderBy(desc(oauthGrants.createdAt));
  return rows.map((row) => ({
    id: row.id,
    label: row.clientLabel,
    connectedAt: row.createdAt.toISOString(),
    lastUsedAt: row.lastUsedAt?.toISOString() ?? null,
  }));
}

export async function disconnectApp(grantId: string, wallet: Address): Promise<boolean> {
  const [grant] = await db()
    .select({ id: oauthGrants.id })
    .from(oauthGrants)
    .where(and(eq(oauthGrants.id, grantId), eq(oauthGrants.wallet, getAddress(wallet)), isNull(oauthGrants.revokedAt)))
    .limit(1);
  if (!grant) return false;
  await revokeGrant(grant.id);
  return true;
}

/** Old requests, dead tokens and registered apps nobody connected, for a daily clean-up. */
export async function purgeExpired(): Promise<void> {
  const dayAgo = new Date(Date.now() - 24 * 3_600_000);
  await db().delete(oauthRequests).where(lt(oauthRequests.expiresAt, dayAgo));
  await db().delete(oauthTokens).where(or(lt(oauthTokens.expiresAt, dayAgo), lt(oauthTokens.revokedAt, dayAgo)));
  const unusedSince = new Date(Date.now() - OAUTH.unusedClientDays * 86_400_000);
  await db()
    .delete(oauthClients)
    .where(
      and(
        eq(oauthClients.kind, "dcr"),
        lt(oauthClients.createdAt, unusedSince),
        notExists(db().select({ id: oauthGrants.id }).from(oauthGrants).where(eq(oauthGrants.clientId, oauthClients.clientId))),
      ),
    );
}
