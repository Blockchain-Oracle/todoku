import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { ImageResponse } from "next/og";

import { formatNaira } from "@/lib/format";
import { googleFont } from "@/lib/og-fonts";
import { payLinkLines } from "@/lib/pay-link-copy";
import { payLinkView } from "@/server/pay-links";

/**
 * The picture a pay link unfurls into (WhatsApp, Telegram, X): what to pay, for what, and whether it's still open,
 * in the receipt's style (warm paper, the operator's logo). Rendered with next/og from the same view as the page.
 */

export const alt = "Todoku pay link";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

async function logoDataUrl(file: string | null): Promise<string | null> {
  if (!file) return null;
  try {
    const bytes = await readFile(join(process.cwd(), "public", "logos", file));
    return `data:image/png;base64,${bytes.toString("base64")}`;
  } catch {
    return null;
  }
}

export default async function PayLinkImage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const view = /^[A-Za-z0-9_-]{8,32}$/.test(id) ? await payLinkView(id).catch(() => null) : null;
  const status = view
    ? view.status === "paid"
      ? { label: "Paid", tone: "success" }
      : view.status === "expired"
        ? { label: view.cancelled ? "Cancelled" : "Expired", tone: "muted" }
        : { label: "Pay with QIE", tone: "open" }
    : null;
  const chip =
    status?.tone === "success"
      ? { background: "#dbe9d4", color: "#1e7a4e" }
      : status?.tone === "open"
        ? { background: "#161617", color: "#f2efe9" }
        : { background: "#e9e4da", color: "#161617" };
  const logo = view ? await logoDataUrl(view.service.logo) : null;

  const amount = view ? formatNaira(view.amountLocal) : "Pay link";
  const line = view ? payLinkLines(view).subtitle : "Not found";
  const footLeft = "Held in an escrow on QIE until it arrives";
  const footRight = "Arrives, or comes back.";
  // Funnel has no naira sign; Inter Tight supplies that one glyph, so every amount keeps its ₦.
  const [display, body, naira] = await Promise.all([
    googleFont("Funnel Display", 600, `todoku${amount}`),
    googleFont("Funnel Sans", 500, `${status?.label ?? ""}${line}${footLeft}${footRight}`),
    googleFont("Inter Tight", 600, "₦"),
  ]);
  const fonts = [
    ...(display ? [{ name: "Display", data: display, weight: 600 as const, style: "normal" as const }] : []),
    ...(body ? [{ name: "Body", data: body, weight: 500 as const, style: "normal" as const }] : []),
    ...(naira ? [{ name: "Naira", data: naira, weight: 600 as const, style: "normal" as const }] : []),
  ];

  // Payday Paper: warm paper, ink type, the outcome as a green (delivered) or blue (refunded) chip, one orange dot.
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
          padding: 64,
          fontFamily: body ? "Body" : "sans-serif",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", alignItems: "flex-start", fontFamily: display ? "Display" : undefined, fontSize: 52, letterSpacing: -2 }}>
            todoku
            <div style={{ width: 14, height: 14, borderRadius: 999, background: "#ff5a1f", marginLeft: 4, marginTop: 6 }} />
          </div>
          {status ? (
            <div style={{ display: "flex", fontSize: 32, padding: "12px 30px", borderRadius: 999, ...chip }}>{status.label}</div>
          ) : null}
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 40,
            background: "#ffffff",
            borderRadius: 48,
            padding: "48px 56px",
            border: "2px solid #e4dfd6",
          }}
        >
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ fontFamily: display ? "Display, Naira" : undefined, fontSize: 136, letterSpacing: -7, lineHeight: 1 }}>{amount}</div>
            <div style={{ fontSize: 38, color: "#8a8784", marginTop: 18 }}>{line}</div>
          </div>
          {logo ? <img src={logo} width={140} height={140} style={{ borderRadius: 999 }} alt="" /> : null}
        </div>

        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 32, fontSize: 28, color: "#8a8784" }}>
          <div style={{ display: "flex" }}>{footLeft}</div>
          <div style={{ display: "flex", alignItems: "center", gap: 12, color: "#161617" }}>
            <div style={{ width: 12, height: 12, borderRadius: 999, background: "#ff5a1f" }} />
            {footRight}
          </div>
        </div>
      </div>
    ),
    { ...size, fonts },
  );
}
