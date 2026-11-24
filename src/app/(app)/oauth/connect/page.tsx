import type { Metadata } from "next";
import { connection } from "next/server";

import { OAuthConnectScreen, type ConnectProblem } from "@/components/app/oauth/connect-screen";
import { pendingRequest } from "@/server/oauth/grants";

/**
 * Connect an AI app (S13b): where Claude, ChatGPT, Codex and others send someone to connect Todoku. One wallet
 * signature, no fee; the app can then see this wallet's orders and saved numbers, and never move money.
 */

export const metadata: Metadata = { title: "Connect an AI app", robots: { index: false } };

const PROBLEMS = new Set<ConnectProblem>(["unknown_app", "bad_redirect", "bad_request", "paused", "busy", "expired"]);
const LOOPBACK = new Set(["127.0.0.1", "[::1]", "localhost"]);

export default async function ConnectPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await connection();
  const params = await searchParams;
  const error = typeof params.error === "string" ? params.error : null;
  const id = typeof params.request === "string" && /^[0-9a-f-]{36}$/.test(params.request) ? params.request : null;
  if (error || !id) {
    const problem = error && PROBLEMS.has(error as ConnectProblem) ? (error as ConnectProblem) : "expired";
    return <OAuthConnectScreen problem={problem} />;
  }
  const request = await pendingRequest(id);
  if (!request) return <OAuthConnectScreen problem="expired" />;
  const redirect = new URL(request.redirectUri);
  const clientHost = request.clientId.startsWith("https://") ? new URL(request.clientId).hostname : null;
  return (
    <OAuthConnectScreen
      request={{
        id: request.id,
        label: request.clientLabel,
        clientHost,
        verified: request.clientId.startsWith("https://"),
        localApp: redirect.protocol === "http:" && LOOPBACK.has(redirect.hostname),
        returnsTo: LOOPBACK.has(redirect.hostname) ? "this computer" : redirect.host,
        expiresAt: request.expiresAt.toISOString(),
      }}
    />
  );
}
