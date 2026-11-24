// Renders banner-{light,dark}.svg (2560x1280, from banner.svg.tpl) and demo-cover.svg (1920x1080) to PNGs with the installed Chrome.
// Run from the repository root: node .github/assets/render-banner.mjs  (needs playwright-core)
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright-core";

const here = process.argv[2] ?? dirname(fileURLToPath(import.meta.url));
const tpl = readFileSync(join(here, "banner.svg.tpl"), "utf8");
const MODES = {
  dark: {
    BG: "#161617", INK: "#f6efe6", MUTED: "#b9aea4", ACCENT: "#ff8a57", DOT: "#ff8a57", DOT_A: "0.55",
    GLOW_CORE: "#ff6a33", GLOW_MID: "#c2410c", GLOW_A: "0.55", GLOW_B: "0.22",
    STRIP: "#221f1d", STRIP_LINE: "#3a332e", OK_BG: "#1f3a22", OK_INK: "#a7e3a0", BEZEL: "#0b0b0c", SHADOW: "0.55",
  },
  light: {
    BG: "#f2efe9", INK: "#161617", MUTED: "#6f6a66", ACCENT: "#e0521c", DOT: "#ff6a33", DOT_A: "0.35",
    GLOW_CORE: "#ff8a57", GLOW_MID: "#f3d7c2", GLOW_A: "0.45", GLOW_B: "0.35",
    STRIP: "#ffffff", STRIP_LINE: "#e4dfd6", OK_BG: "#dcefd6", OK_INK: "#1d5a22", BEZEL: "#161617", SHADOW: "0.22",
  },
};
const jobs = Object.entries(MODES).map(([mode, v]) => {
  let svg = tpl.replaceAll("{{MODE}}", mode);
  for (const [k, val] of Object.entries(v)) svg = svg.replaceAll(`{{${k}}}`, val);
  const file = join(here, `banner-${mode}.svg`);
  writeFileSync(file, svg);
  return { file, out: join(here, `banner-${mode}.png`), w: 2560, h: 1280 };
});
for (const extra of ["demo-cover"]) {
  try { readFileSync(join(here, `${extra}.svg`)); jobs.push({ file: join(here, `${extra}.svg`), out: join(here, `${extra}.png`), w: 1920, h: 1080 }); } catch {}
}

const browser = await chromium.launch({ channel: "chrome" });
const page = await browser.newPage({ deviceScaleFactor: 1 });
for (const { file, out, w, h } of jobs) {
  await page.setViewportSize({ width: w, height: h });
  await page.goto(pathToFileURL(file).href, { waitUntil: "networkidle" });
  await page.evaluate(() => document.fonts?.ready);
  await page.waitForTimeout(400);
  await page.screenshot({ path: out });
  console.log("wrote", out);
}
await browser.close();
