// Bundles the worker and its health check into dist/*.mjs for the `worker` Docker target.
import { build } from "esbuild";

await build({
  entryPoints: {
    worker: "src/worker/main.ts",
    healthcheck: "src/worker/healthcheck.ts",
  },
  outdir: "dist",
  outExtension: { ".js": ".mjs" },
  bundle: true,
  // Keep class and function names: libraries check them (node-fetch, used by grammY, rejects an AbortSignal whose
  // class esbuild renamed to dodge a clash, and every Telegram request then fails).
  keepNames: true,
  platform: "node",
  // `server-only` throws outside React's server build; under this condition it resolves to its empty module.
  conditions: ["react-server"],
  target: "node22",
  format: "esm",
  sourcemap: true,
  tsconfig: "tsconfig.json",
  // pg tries an optional native binding; it is not installed and not needed.
  external: ["pg-native"],
  // CommonJS dependencies (pg) call require(); give the ESM bundle one.
  banner: {
    js: "import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);",
  },
  logLevel: "info",
});
