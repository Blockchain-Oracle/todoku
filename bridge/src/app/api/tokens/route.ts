import { connection } from "next/server";

import { popularTokens, searchTokens } from "@/server/tokens";

/** GET /api/tokens → the popular list; GET /api/tokens?q=usdc → search. */
export async function GET(request: Request): Promise<Response> {
  await connection();
  const q = new URL(request.url).searchParams.get("q");
  try {
    const tokens = q ? await searchTokens(q) : await popularTokens();
    return Response.json({ tokens }, { headers: { "cache-control": q ? "public, max-age=60" : "public, max-age=600" } });
  } catch (error) {
    console.error("[api/tokens]", error);
    return Response.json({ tokens: [], error: "Token list is unavailable right now" }, { status: 502 });
  }
}
