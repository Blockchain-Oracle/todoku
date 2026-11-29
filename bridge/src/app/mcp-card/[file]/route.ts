import { BRIDGE_CARD_FILES, BRIDGE_CARD_VERSION } from "@/mcp/generated/bridge-card-html";

/**
 * The in-chat bridge card's code (bridge.js, and the wallet's chunk it loads when someone connects), loaded by the
 * card's page inside the chat app's sandbox. Open to every origin, because the sandbox's origin is the chat app's.
 * bridge.js's URL carries the build's version and the chunks' names their own hash, so both cache for a year.
 */
export async function GET(request: Request, ctx: RouteContext<"/mcp-card/[file]">) {
  const { file } = await ctx.params;
  const code = Object.hasOwn(BRIDGE_CARD_FILES, file) ? BRIDGE_CARD_FILES[file] : undefined;
  if (code === undefined) return new Response("Not found", { status: 404 });
  const versioned = file !== "bridge.js" || new URL(request.url).searchParams.get("v") === BRIDGE_CARD_VERSION;
  return new Response(code, {
    headers: {
      "content-type": "text/javascript; charset=utf-8",
      "access-control-allow-origin": "*",
      "cache-control": versioned ? "public, max-age=31536000, immutable" : "public, max-age=60",
    },
  });
}
