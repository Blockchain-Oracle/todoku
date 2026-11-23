import { connection } from "next/server";
import { z } from "zod";

import { AGENT } from "@/config/constants";
import { AgentError, agentState, applyAsAgent, profileOf, qualify, updateAgent } from "@/server/agents";
import { sessionAddress } from "@/server/auth/session";
import { rateLimit } from "@/server/rate-limit";

/**
 * /api/agent (C10), signed in: GET where the wallet stands (qualification and, once an agent, its profile);
 * POST applies (or updates the application); PATCH edits the storefront and printer settings.
 */

const NO_STORE = { "cache-control": "no-store, private" };

const fields = z.object({
  shopName: z.string().max(80).optional(),
  area: z.string().max(80).optional(),
  phone: z.string().max(20).optional(),
  handle: z.string().max(40).optional(),
  offers: z.array(z.string().max(20)).max(10).optional(),
  printWidth: z.number().int().optional(),
});

const STATUS: Record<AgentError["code"], number> = {
  not_qualified: 403,
  bad_request: 400,
  handle_taken: 409,
  not_found: 404,
  try_later: 503,
};

/** Applying and editing check names with QIE ID, whose quota the whole server shares: a few tries per wallet. */
const WRITES_PER_TEN_MINUTES = 10;

function failure(error: unknown): Response {
  if (error instanceof AgentError) {
    return Response.json({ error: { code: error.code, message: error.message } }, { status: STATUS[error.code], headers: NO_STORE });
  }
  console.error("[agent] unexpected error", error);
  return Response.json({ error: { code: "unexpected", message: "Something went wrong" } }, { status: 500, headers: NO_STORE });
}

export async function GET() {
  await connection();
  const wallet = await sessionAddress();
  if (!wallet) return Response.json({ error: "signed_out" }, { status: 401, headers: NO_STORE });
  const state = await agentState(wallet);
  const qualification = await qualify(wallet);
  return Response.json(
    {
      qualification,
      profile: state ? profileOf(state) : null,
      discountShare: AGENT.discountShare,
      shopShare: AGENT.shopShare,
    },
    { headers: NO_STORE },
  );
}

async function write(request: Request, run: (wallet: `0x${string}`, input: z.infer<typeof fields>) => Promise<unknown>) {
  await connection();
  const wallet = await sessionAddress();
  if (!wallet) return Response.json({ error: "signed_out" }, { status: 401, headers: NO_STORE });
  const limited = rateLimit(`agent-write:${wallet.toLowerCase()}`, WRITES_PER_TEN_MINUTES, 10 * 60_000);
  if (!limited.ok) {
    return Response.json(
      { error: { code: "rate_limited", message: "Too many changes. Try again in a few minutes" } },
      { status: 429, headers: { ...NO_STORE, "retry-after": String(limited.retryAfterSeconds) } },
    );
  }
  const parsed = fields.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ error: { code: "bad_request", message: "Check the details" } }, { status: 400, headers: NO_STORE });
  }
  try {
    await run(wallet, parsed.data);
    const state = await agentState(wallet);
    return Response.json({ profile: state ? profileOf(state) : null }, { headers: NO_STORE });
  } catch (error) {
    return failure(error);
  }
}

export function POST(request: Request) {
  return write(request, applyAsAgent);
}

export function PATCH(request: Request) {
  return write(request, updateAgent);
}
