import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { ImageResponse } from "next/og";

import { formatNaira } from "@/lib/format";
import { orderTitle, recipientLabel, statusLabel } from "@/lib/order-copy";
import { orderByReceiptSlug } from "@/server/orders/transition";
import { orderView } from "@/server/orders/view";

/**
 * The picture a shared receipt link unfurls into (WhatsApp, X, Telegram): the amount, what it was, and whether it
 * arrived, on Todoku's dark stage with the operator's logo. Rendered with next/og from the same order view.
 */

export const alt = "Todoku receipt";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/**
 * The app's own fonts for the image (the default one has no ₦). Google Fonts serves TrueType to a plain server
 * fetch, subset to the characters drawn; cached per process.
 */
const fontCache = new Map<string, Promise<ArrayBuffer | null>>();

function googleFont(family: string, weight: number, text: string): Promise<ArrayBuffer | null> {
  const key = `${family}:${weight}:${text}`;
  let font = fontCache.get(key);
  if (!font) {
    font = (async () => {
      try {
        const query = `family=${family.replace(/ /g, "+")}:wght@${weight}&text=${encodeURIComponent(text)}`;
        const css = await (await fetch(`https://fonts.googleapis.com/css2?${query}`)).text();
        const url = css.match(/src: url\((.+?)\) format\('(?:opentype|truetype)'\)/)?.[1];
        return url ? await (await fetch(url)).arrayBuffer() : null;
      } catch {
        return null;
      }
    })();
    fontCache.set(key, font);
  }
  return font;
}

async function logoDataUrl(file: string | null): Promise<string | null> {
  if (!file) return null;
  try {
    const bytes = await readFile(join(process.cwd(), "public", "logos", file));
    return `data:image/png;base64,${bytes.toString("base64")}`;
  } catch {
    return null;
  }
}

export default async function ReceiptImage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const order = /^[A-Za-z0-9_-]{8,32}$/.test(slug) ? await orderByReceiptSlug(slug) : null;
  const view = order ? await orderView(order) : null;
  const status = view ? statusLabel(view.status) : null;
  const good = status?.tone === "success";
  const logo = view ? await logoDataUrl(view.service.logo) : null;

  const amount = view ? formatNaira(view.amountLocal) : "Receipt";
  const line = view ? `${orderTitle(view)} to ${recipientLabel(view)}` : "Not found";
  const footLeft = "Paid with QIE · on the QIE blockchain";
  const footRight = "Delivered, or your money back";
  const [display, body] = await Promise.all([
    googleFont("Bricolage Grotesque", 800, `todoku${amount}`),
    googleFont("Geist", 500, `${status?.label ?? ""}${line}${footLeft}${footRight}`),
  ]);
  const fonts = [
    ...(display ? [{ name: "Display", data: display, weight: 800 as const, style: "normal" as const }] : []),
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
          background: "#000000",
          color: "#ffffff",
          padding: 72,
          fontFamily: body ? "Body" : "sans-serif",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ fontFamily: display ? "Display" : undefined, fontSize: 48, fontWeight: 800, letterSpacing: -1 }}>
            todoku
          </div>
          {status ? (
            <div
              style={{
                display: "flex",
                fontSize: 30,
                fontWeight: 700,
                padding: "12px 28px",
                borderRadius: 999,
                background: good ? "#9fe870" : "#2a2a2a",
                color: good ? "#163300" : "#ffffff",
              }}
            >
              {status.label}
            </div>
          ) : null}
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 40 }}>
          {logo ? (
            <img src={logo} width={150} height={150} style={{ borderRadius: 999 }} alt="" />
          ) : null}
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div
              style={{
                fontFamily: display ? "Display" : undefined,
                fontSize: 128,
                fontWeight: 800,
                letterSpacing: -4,
                lineHeight: 1,
              }}
            >
              {amount}
            </div>
            <div style={{ fontSize: 40, color: "#a3a3a3", marginTop: 16 }}>{line}</div>
          </div>
        </div>

        <div style={{ display: "flex", justifyContent: "space-between", gap: 32, fontSize: 28, color: "#a3a3a3" }}>
          <div style={{ display: "flex" }}>{footLeft}</div>
          <div style={{ display: "flex", color: "#9fe870" }}>{footRight}</div>
        </div>
      </div>
    ),
    { ...size, fonts },
  );
}
