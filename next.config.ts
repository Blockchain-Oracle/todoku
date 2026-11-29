import { createMDX } from "fumadocs-mdx/next";
import type { NextConfig } from "next";

/**
 * mcp.<app host> (mcp.todokupay.xyz) is the MCP's own home: the endpoint (/mcp, src/app/mcp/route.ts + src/proxy.ts),
 * its sign-in metadata (/.well-known) and the guide at /. Every other path there belongs to the main site.
 */
const APP_ORIGIN = new URL(process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000").origin;
const ON_MCP_HOST = [{ type: "host" as const, value: "mcp\\..+" }];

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
      // The MCP host: its root opens the AI apps guide (until the MCP home page ships); anything that isn't the
      // endpoint, its metadata or Next's own assets goes to the main site.
      { source: "/", has: ON_MCP_HOST, destination: `${APP_ORIGIN}/docs/guide/ai-apps`, permanent: false },
      { source: "/:path((?!mcp$|\\.well-known/|_next/).+)", has: ON_MCP_HOST, destination: `${APP_ORIGIN}/:path`, permanent: false },
    ];
  },
  // Every docs page as Markdown for AI readers: /docs/<page>.md, and each section's full text as .txt.
  async rewrites() {
    return [
      { source: "/docs/:path*.md", destination: "/llms.mdx/docs/:path*.md" },
      { source: "/docs/:path*.txt", destination: "/llms.mdx/docs/:path*.txt" },
    ];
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
