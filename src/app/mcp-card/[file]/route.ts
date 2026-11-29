import { BILL_CARD_JS, BILL_CARD_VERSION } from "@/mcp/generated/bill-card-html";

/**
 * The in-chat card's code (card.js), loaded by the card's page inside the chat app's sandbox. Open to every origin,
 * because the sandbox's origin is the chat app's. The URL carries the build's version, so it caches for a year.
 */
const CARDS: Record<string, string> = { "bill.js": BILL_CARD_JS };

export async function GET(request: Request, ctx: RouteContext<"/mcp-card/[file]">) {
  const { file } = await ctx.params;
  const code = CARDS[file];
  if (!code) return new Response("Not found", { status: 404 });
  const versioned = new URL(request.url).searchParams.get("v") === BILL_CARD_VERSION;
  return new Response(code, {
    headers: {
      "content-type": "text/javascript; charset=utf-8",
      "access-control-allow-origin": "*",
      "cache-control": versioned ? "public, max-age=31536000, immutable" : "public, max-age=60",
    },
  });
}
