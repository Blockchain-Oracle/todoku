import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Self-hosted on Coolify: a standalone server bundle for the `web` Docker target.
  output: "standalone",
  // Never write AGENTS.md (agent guidance lives outside the repo).
  agentRules: false,
  cacheComponents: true,
  partialPrefetching: true,
  // Long-running Postgres job queue; keep it as a plain Node dependency instead of bundling it.
  serverExternalPackages: ["pg-boss"],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
