import { ImageResponse } from "next/og";

export const alt = "Todoku Bridge: bridge to QIE, and back";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/** The landing's share card: the promise and every chain it takes, in Payday Paper's ink on paper. */
export default function Image() {
  const chains = ["ETH", "BNB", "BASE", "ARB", "OP", "POL", "AVAX", "SOL", "TRX", "TON"];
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
        <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
          {chains.map((c) => (
            <div key={c} style={{ display: "flex", padding: "8px 16px", borderRadius: 999, background: "#E6E1D8", fontSize: 22, fontWeight: 600 }}>
              {c}
            </div>
          ))}
          <div style={{ display: "flex", fontSize: 30, margin: "0 8px" }}>→</div>
          <div style={{ display: "flex", padding: "8px 18px", borderRadius: 999, background: "#161617", color: "#F2EFE9", fontSize: 24, fontWeight: 700 }}>QIE</div>
        </div>
      </div>
    ),
    size,
  );
}
