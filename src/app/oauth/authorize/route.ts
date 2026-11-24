import { connection } from "next/server";

import { OAUTH } from "@/config/constants";
import { clientEnv } from "@/config/env";
import { consentCookie, startAuthorization } from "@/server/oauth/authorize";
import { clientIp, rateLimit } from "@/server/rate-limit";

/**
 * GET /oauth/authorize: where an AI app sends someone to connect Todoku (S13b). A good request becomes a sign-in
 * request and a cookie tying it to this browser, then the consent page; a bad one is explained or sent back.
 */
export async function GET(request: Request) {
  await connection();
  const origin = new URL(clientEnv.NEXT_PUBLIC_APP_URL).origin;
  const page = (query: string) => Response.redirect(`${origin}/oauth/connect?${query}`, 303);
  if (!rateLimit(`oauth-authorize:${clientIp(request)}`, OAUTH.requestsPerIpPerMinute, 60_000).ok) return page("error=busy");

  const outcome = await startAuthorization(new URL(request.url).searchParams);
  if (outcome.kind === "page_error") return page(`error=${outcome.reason}`);
  if (outcome.kind === "redirect") return Response.redirect(outcome.url, 303);

  const response = page(`request=${outcome.requestId}`);
  const secure = origin.startsWith("https://") ? "; Secure" : "";
  const headers = new Headers(response.headers);
  headers.append(
    "set-cookie",
    `${consentCookie(outcome.requestId)}=${outcome.requestId}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${OAUTH.requestTtlSeconds}${secure}`,
  );
  headers.set("cache-control", "no-store");
  return new Response(null, { status: 303, headers });
}
