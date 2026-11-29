import { ImageResponse } from "next/og";

import { findChain } from "@/engine/chains";
import { ogLogo } from "@/server/og-logo";

export const alt = "Todoku Bridge: bridge to QIE, and back";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/** Every source chain, in the order the picker ranks them (7 EVM, then Solana, Tron, TON). */
const SOURCES = [1, 56, 8453, 42161, 10, 137, 43114, 792703809, 728126428, 224235520] as const;
const SHORT: Record<number, string> = { 1: "ETH", 56: "BNB", 8453: "Base", 42161: "Arb", 10: "OP", 137: "Polygon", 43114: "Avax", 792703809: "Solana", 728126428: "Tron", 224235520: "TON" };

/** The landing's share card: the promise, and every chain it takes with its real logo, in Payday Paper's ink on paper. */
export default async function Image() {
  const logos = await Promise.all(SOURCES.map((id) => ogLogo(findChain(id)?.logo)));
  const qie = await ogLogo("/tokens/qie.webp");
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: 72, background: "#F2EFE9", color: "#161617" }}>
        <div style={{ display: "flex", fontSize: 30, fontWeight: 700, letterSpacing: -1 }}>
          todoku<span style={{ color: "#ff5a1f" }}>°</span>
          <span style={{ marginLeft: 10, fontWeight: 400, color: "#6b6862" }}>bridge</span>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
          <div style={{ display: "flex", fontSize: 96, fontWeight: 800, letterSpacing: -4, lineHeight: 1 }}>
            Bridge to QIE,<span style={{ marginLeft: 22, color: "#a9a59d" }}>and back.</span>
          </div>
          <div style={{ display: "flex", fontSize: 32, color: "#6b6862" }}>Any token from ten chains. You pick what lands on QIE. No Todoku fee.</div>
        </div>
        {/* The chains as their own logos (no labels needed), then QIE: one line. */}
        <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
          {SOURCES.map((id, i) =>
            logos[i] ? (
              <img key={id} src={logos[i]!} width={56} height={56} style={{ borderRadius: 16, border: "4px solid #E6E1D8" }} alt={SHORT[id]} />
            ) : (
              <div key={id} style={{ display: "flex", padding: "12px 14px", borderRadius: 16, background: "#E6E1D8", fontSize: 20, fontWeight: 600 }}>
                {SHORT[id]}
              </div>
            ),
          )}
          <div style={{ display: "flex", fontSize: 36, margin: "0 10px", color: "#6b6862" }}>→</div>
          <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 22px 8px 8px", borderRadius: 999, background: "#161617", color: "#F2EFE9", fontSize: 28, fontWeight: 700 }}>
            {qie ? <img src={qie} width={44} height={44} style={{ borderRadius: 999 }} alt="" /> : null}
            QIE
          </div>
        </div>
      </div>
    ),
    size,
  );
}
