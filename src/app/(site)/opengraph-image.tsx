import { ImageResponse } from "next/og";

import { googleFont } from "@/lib/og-fonts";

/**
 * The picture a link to Todoku unfurls into: the hero line on warm paper, the motto with its orange dot. The same
 * words as the landing hero, so a shared link and the page agree.
 */

export const alt = "Todoku: airtime, power and TV, paid in QIE. Delivered, or refunded.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const LINE_1 = "Airtime, power and TV, paid in QIE.";
const LINE_2 = "Delivered, or refunded.";
const MOTTO = "Arrives, or comes back.";
const FOOT = "An escrow on QIE holds every payment until the bill lands.";

export default async function SiteImage() {
  const [display, body] = await Promise.all([
    googleFont("Funnel Display", 600, `todoku${LINE_1}${LINE_2}`),
    googleFont("Funnel Sans", 500, `${MOTTO}${FOOT}届`),
  ]);
  const fonts = [
    ...(display ? [{ name: "Display", data: display, weight: 600 as const, style: "normal" as const }] : []),
    ...(body ? [{ name: "Body", data: body, weight: 500 as const, style: "normal" as const }] : []),
  ];

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          background: "#f2efe9",
          color: "#161617",
          padding: 72,
          fontFamily: body ? "Body" : "sans-serif",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", alignItems: "flex-start", fontFamily: display ? "Display" : undefined, fontSize: 56, letterSpacing: -2 }}>
            todoku
            <div style={{ width: 15, height: 15, borderRadius: 999, background: "#ff5a1f", marginLeft: 4, marginTop: 6 }} />
          </div>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 12,
              fontSize: 28,
              padding: "12px 24px",
              borderRadius: 999,
              border: "2px solid #e4dfd6",
              background: "#ffffff",
            }}
          >
            <div style={{ width: 12, height: 12, borderRadius: 999, background: "#ff5a1f" }} />
            {MOTTO}
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", fontFamily: display ? "Display" : undefined, fontSize: 84, letterSpacing: -3.5, lineHeight: 1.02 }}>
          <div style={{ display: "flex" }}>{LINE_1}</div>
          <div style={{ display: "flex", color: "#8a8784" }}>{LINE_2}</div>
        </div>

        <div style={{ display: "flex", fontSize: 30, color: "#8a8784" }}>{FOOT}</div>
      </div>
    ),
    { ...size, fonts },
  );
}
