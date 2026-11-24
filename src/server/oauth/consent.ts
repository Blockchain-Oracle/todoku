import { cookies } from "next/headers";
import { z } from "zod";

import { consentCookie } from "./authorize";
import { issuer } from "./config";

/**
 * The consent page's own calls (message, approve, deny) must come from Todoku's page, in the browser that started the
 * sign-in: an Origin check against our site, plus the cookie /oauth/authorize set for that request.
 */
export async function consentCall<S extends z.ZodObject>(
  request: Request,
  schema: S,
): Promise<{ ok: true; body: z.infer<S> & { requestId: string } } | { ok: false; response: Response }> {
  if (request.headers.get("origin") !== issuer()) {
    return { ok: false, response: Response.json({ error: "bad_origin" }, { status: 403 }) };
  }
  const parsed = schema.extend({ requestId: z.string().uuid() }).safeParse(await request.json().catch(() => null));
  if (!parsed.success) return { ok: false, response: Response.json({ error: "bad_request" }, { status: 400 }) };
  const body = parsed.data as z.infer<S> & { requestId: string };
  const jar = await cookies();
  if (jar.get(consentCookie(body.requestId))?.value !== body.requestId) {
    return { ok: false, response: Response.json({ error: "wrong_browser" }, { status: 403 }) };
  }
  return { ok: true, body };
}
