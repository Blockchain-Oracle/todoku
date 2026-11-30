import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // The bundled worker (scripts/build-worker.mjs) and Foundry output.
    "dist/**",
    "contracts/out/**",
    "contracts/cache/**",
    "contracts/lib/**",
    // The bundled in-chat bill card (scripts/build-widget.mjs).
    "src/mcp/generated/**",
    // Todoku Bridge is its own app with its own lint (bridge/).
    "bridge/**",
    // Local tooling: other worktrees and their builds, films and their renders.
    ".claude/**",
    "video/**",
  ]),
  // CommonJS files (scripts/server-entry.cjs runs beside Next's standalone server.js) load modules with require().
  {
    files: ["**/*.cjs"],
    rules: { "@typescript-eslint/no-require-imports": "off" },
  },
]);

export default eslintConfig;
