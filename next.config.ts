import { createMDX } from "fumadocs-mdx/next";
import type { NextConfig } from "next";

/**
 * mcp.<app host> (mcp.todokupay.xyz) is the MCP's own home: the endpoint (/mcp, src/app/mcp/route.ts + src/proxy.ts),
 * its sign-in metadata (/.well-known), the page at / (src/app/mcp-home), the Claude Code plugin (/marketplace.json,
 * /plugins/) and the files that page shows. Every other path there belongs to the main site.
 */
const APP = new URL(process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000");
const APP_ORIGIN = APP.origin;
const MCP_ORIGIN = `${APP.protocol}//mcp.${APP.host}`;
const ON_MCP_HOST = [{ type: "host" as const, value: "mcp\\..+" }];
/** What the MCP host serves itself: the endpoint, its metadata, its page and the page's files. */
const MCP_OWN = "mcp$|mcp-home$|\\.well-known/|_next/|marketplace\\.json$|plugins/|logos/|docs/shots/|icon|favicon|apple-icon";

const nextConfig: NextConfig = {
  // The floating dev badge covers the app's own navigation in local screenshots.
  devIndicators: false,
  // Self-hosted on Coolify: a standalone server bundle for the `web` Docker target.
  output: "standalone",
  // Never write AGENTS.md (agent guidance lives outside the repo).
  agentRules: false,
  cacheComponents: true,
  partialPrefetching: true,
  // Long-running Postgres job queue; keep it as a plain Node dependency instead of bundling it.
  serverExternalPackages: ["pg-boss"],
  // The AI app sign-in page must never be framed by another site (clickjacking the wallet approval).
  async headers() {
    return [
      // The chat card loads Todoku's own fonts from here (a FontFace from the chat app's sandbox needs CORS).
      { source: "/fonts/:file*", headers: [{ key: "Access-Control-Allow-Origin", value: "*" }, { key: "Cache-Control", value: "public, max-age=31536000, immutable" }] },
      {
        source: "/oauth/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
          { key: "Referrer-Policy", value: "no-referrer" },
        ],
      },
    ];
  },
  async redirects() {
    return [
      // The docs' four sections are tabs, so /docs itself opens the Guide.
      { source: "/docs", destination: "/docs/guide", permanent: false },
      // The MCP host: anything it doesn't serve itself goes to the main site; the MCP home lives only on its host.
      { source: `/:path((?!${MCP_OWN}).+)`, has: ON_MCP_HOST, destination: `${APP_ORIGIN}/:path`, permanent: false },
      { source: "/mcp-home", missing: ON_MCP_HOST, destination: `${MCP_ORIGIN}/`, permanent: false },
    ];
  },
  // Every docs page as Markdown for AI readers: /docs/<page>.md, and each section's full text as .txt.
  async rewrites() {
    return {
      // The MCP host's root is the MCP home (before the landing page at / is matched).
      beforeFiles: [{ source: "/", has: ON_MCP_HOST, destination: "/mcp-home" }],
      afterFiles: [
        { source: "/docs/:path*.md", destination: "/llms.mdx/docs/:path*.md" },
        { source: "/docs/:path*.txt", destination: "/llms.mdx/docs/:path*.txt" },
      ],
      fallback: [],
    };
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

// MDX for the docs (content/docs), compiled by fumadocs-mdx.
export default createMDX()(nextConfig);
