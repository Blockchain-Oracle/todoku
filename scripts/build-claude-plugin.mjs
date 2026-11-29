// The Claude Code plugin (plugins/claude-code/todoku): zipped to public/plugins/todoku.zip, with the marketplace that
// points at it in public/marketplace.json (its SHA-256 included). Claude Code fetches both from mcp.todokupay.xyz:
//   /plugin install todoku --marketplace https://mcp.todokupay.xyz/marketplace.json
// Run after changing the plugin: node scripts/build-claude-plugin.mjs
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";

const dir = "plugins/claude-code/todoku";
const zip = "public/plugins/todoku.zip";
const manifest = JSON.parse(readFileSync(`${dir}/.claude-plugin/plugin.json`, "utf8"));

// The same bytes every time: fixed file times, no extra attributes.
const fixed = new Date("2026-11-29T00:00:00Z");
utimesSync(`${dir}/.claude-plugin/plugin.json`, fixed, fixed);
utimesSync(`${dir}/.claude-plugin`, fixed, fixed);
rmSync(zip, { force: true });
execFileSync("zip", ["-X", "-q", "-r", `${process.cwd()}/${zip}`, ".claude-plugin"], { cwd: dir });

const sha256 = createHash("sha256").update(readFileSync(zip)).digest("hex");
const marketplace = {
  name: "todoku",
  owner: { name: "Todoku", url: "https://todokupay.xyz" },
  description: "Todoku for Claude Code: pay Nigerian bills with QIE, and bridge to QIE from ten chains.",
  plugins: [
    {
      name: manifest.name,
      description: manifest.description,
      version: manifest.version,
      homepage: manifest.homepage,
      source: { source: "archive", url: "https://mcp.todokupay.xyz/plugins/todoku.zip", sha256 },
    },
  ],
};
writeFileSync("public/marketplace.json", `${JSON.stringify(marketplace, null, 2)}\n`);
console.log(`todoku plugin: ${zip} (${sha256.slice(0, 12)}…), public/marketplace.json`);
