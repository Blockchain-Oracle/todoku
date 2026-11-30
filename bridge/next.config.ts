import path from "node:path";

import type { NextConfig } from "next";

/**
 * Todoku Bridge lives in todoku/bridge/. Next's root finder would otherwise climb to Todoku's own
 * pnpm-workspace.yaml one folder up, so both roots are pinned to this folder: the standalone server lands at
 * .next/standalone/server.js locally and in Docker alike, and no import resolves from Todoku's node_modules.
 */
const root = path.resolve(__dirname);

const nextConfig: NextConfig = {
  output: "standalone",
  outputFileTracingRoot: root,
  // Never write AGENTS.md (agent guidance lives outside the repo).
  agentRules: false,
  cacheComponents: true,
  partialPrefetching: true,
  serverExternalPackages: ["pg-boss"],
  // One demo for both products, on Todoku's site.
  async redirects() {
    return [{ source: "/demo", destination: "https://todokupay.xyz/demo", permanent: false }];
  },
  // The chat card loads the bridge's own fonts from here (a FontFace from the chat app's sandbox needs CORS).
  async headers() {
    return [{ source: "/fonts/:file*", headers: [{ key: "Access-Control-Allow-Origin", value: "*" }, { key: "Cache-Control", value: "public, max-age=31536000, immutable" }] }];
  },
  turbopack: {
    root,
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
