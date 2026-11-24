/* eslint-disable @next/next/no-img-element -- next/og renders plain img */
/**
 * Renders the Telegram bot's pictures (C15) in Todoku's receipt style, into public/brand/:
 * - telegram-avatar.png: the profile photo (ink, a paper "t" and the orange dot; Telegram crops it to a circle).
 * - telegram-intro.png: the picture above "What can this bot do?" in an empty chat (set in BotFather).
 * Run: pnpm tsx scripts/telegram-brand.tsx   (then scripts/telegram-setup.ts uploads the avatar)
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { ImageResponse } from "next/og";

import { googleFont } from "../src/lib/og-fonts";

const INK = "#161617";
const PAPER = "#f2efe9";
const LIVE = "#ff5a1f";
const OUT = join(process.cwd(), "public", "brand");

async function logo(file: string): Promise<string> {
  const bytes = await readFile(join(process.cwd(), "public", "logos", file));
  return `data:image/png;base64,${bytes.toString("base64")}`;
}

async function save(name: string, response: ImageResponse): Promise<void> {
  await writeFile(join(OUT, name), Buffer.from(await response.arrayBuffer()));
  console.log("wrote", join("public", "brand", name));
}

async function main(): Promise<void> {
  await mkdir(OUT, { recursive: true });
  const display = await googleFont("Funnel Display", 600, "tPay any bill with QIE.Delivered, or refunded.");
  const body = await googleFont("Funnel Sans", 500, "Airtime · Data · Power · TV · Exam PINs");
  const fonts = [
    ...(display ? [{ name: "Display", data: display, weight: 600 as const, style: "normal" as const }] : []),
    ...(body ? [{ name: "Body", data: body, weight: 500 as const, style: "normal" as const }] : []),
  ];

  // Profile photo: shown as a circle, so the mark sits in the middle with room to spare.
  await save(
    "telegram-avatar.png",
    new ImageResponse(
      (
        <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: INK }}>
          <div style={{ display: "flex", alignItems: "flex-start", fontFamily: "Display", fontSize: 420, lineHeight: 1, color: PAPER, letterSpacing: -12, marginTop: -40 }}>
            t
            <div style={{ width: 64, height: 64, borderRadius: 999, background: LIVE, marginLeft: 10, marginTop: 70 }} />
          </div>
        </div>
      ),
      { width: 640, height: 640, fonts },
    ),
  );

  // Empty-chat picture (640×360): what it is, whose bills, and the promise.
  const logos = await Promise.all(["mtn.png", "airtel.png", "glo.png", "dstv.png", "gotv.png"].map(logo));
  await save(
    "telegram-intro.png",
    new ImageResponse(
      (
        <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", background: PAPER, color: INK, padding: 40, fontFamily: "Body" }}>
          <div style={{ display: "flex", alignItems: "center" }}>
            {logos.map((src, i) => (
              <img key={src.slice(-16)} src={src} width={58} height={58} style={{ borderRadius: 999, border: `4px solid ${PAPER}`, marginLeft: i === 0 ? 0 : -14, background: "#fff" }} alt="" />
            ))}
          </div>
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ fontFamily: "Display", fontSize: 50, letterSpacing: -2.2, lineHeight: 1 }}>Pay any bill with QIE.</div>
            <div style={{ display: "flex", alignItems: "center", fontFamily: "Display", fontSize: 50, letterSpacing: -2.2, lineHeight: 1.05, color: "#8a8784" }}>
              Delivered, or refunded.
              <div style={{ width: 16, height: 16, borderRadius: 999, background: LIVE, marginLeft: 10, marginTop: 8 }} />
            </div>
          </div>
          <div style={{ display: "flex", fontSize: 22, color: "#8a8784" }}>Airtime · Data · Power · TV · Exam PINs</div>
        </div>
      ),
      { width: 640, height: 360, fonts },
    ),
  );
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
