import { ImageResponse } from "next/og";
import { connection } from "next/server";

import { chainCode, transferRow } from "@/features/explorer/row";
import { STATUS } from "@/features/explorer/status";
import type { ServerTransfer } from "@/features/flow/api";
import { getTransfer, publicTransfer } from "@/server/transfers/store";

export const alt = "A transfer on Todoku Bridge";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/**
 * A shared /t link shows the transfer itself (revamp R6): from → to as chain codes, the amounts, and its status, from
 * the same record and row view as the page (rule 7). Public words only.
 */
export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await params;
  const row = await getTransfer(id).then((t) => (t ? transferRow(publicTransfer(t) as unknown as ServerTransfer) : null)).catch(() => null);
  const status = row ? STATUS[row.status] : null;
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: 72, background: "#F2EFE9", color: "#161617" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div style={{ display: "flex", fontSize: 30, fontWeight: 700 }}>
            todoku<span style={{ color: "#ff5a1f" }}>°</span>
            <span style={{ marginLeft: 10, fontWeight: 400, color: "#6b6862" }}>bridge</span>
          </div>
          {status ? <div style={{ display: "flex", padding: "10px 22px", borderRadius: 999, background: "#E6E1D8", fontSize: 26, fontWeight: 700 }}>{status.label}</div> : null}
        </div>
        {row ? (
          <div style={{ display: "flex", alignItems: "center", gap: 40 }}>
            <div style={{ display: "flex", flexDirection: "column" }}>
              <div style={{ display: "flex", fontSize: 120, fontWeight: 800, letterSpacing: -5, lineHeight: 1 }}>{chainCode(row.from.chainId)}</div>
              <div style={{ display: "flex", fontSize: 36, color: "#6b6862" }}>
                {row.from.amount ?? "—"} {row.from.symbol}
              </div>
            </div>
            <div style={{ display: "flex", fontSize: 80, color: "#a9a59d" }}>→</div>
            <div style={{ display: "flex", flexDirection: "column" }}>
              <div style={{ display: "flex", fontSize: 120, fontWeight: 800, letterSpacing: -5, lineHeight: 1 }}>{chainCode(row.to.chainId)}</div>
              <div style={{ display: "flex", fontSize: 36, color: "#6b6862" }}>
                {row.to.estimate ? "≈ " : ""}
                {row.to.amount ?? "—"} {row.to.symbol}
              </div>
            </div>
          </div>
        ) : (
          <div style={{ display: "flex", fontSize: 72, fontWeight: 800 }}>No transfer with this link</div>
        )}
        <div style={{ display: "flex", fontSize: 26, color: "#6b6862" }}>bridge.todokupay.xyz/t/{id}</div>
      </div>
    ),
    size,
  );
}
