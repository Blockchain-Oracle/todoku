import { create } from "qrcode";

/**
 * A pay link as one picture to send (WhatsApp status, a group chat, a printout): Todoku's mark, the amount, the bill
 * with its network's logo, the note, a big QR code anyone's wallet camera opens, and the link written out. Drawn
 * in the browser on a canvas (same-origin images only, so it can be exported), 1080×1350 like a phone post.
 */

const W = 1080;
const H = 1350;
const INK = "#161617";
const PAPER = "#f2efe9";
const LIVE = "#ff6a33";

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** The site's display font when it's loaded, else the system's. */
function displayFont(): string {
  const el = document.querySelector(".font-display");
  const family = el ? getComputedStyle(el).fontFamily : "";
  return family || "ui-sans-serif, -apple-system, system-ui, Helvetica, Arial, sans-serif";
}

function fitText(ctx: CanvasRenderingContext2D, text: string, max: number): string {
  if (ctx.measureText(text).width <= max) return text;
  let t = text;
  while (t.length > 1 && ctx.measureText(`${t}…`).width > max) t = t.slice(0, -1);
  return `${t}…`;
}

export async function payCardBlob(input: { url: string; amount: string; subtitle: string; note?: string | null; logo?: string | null }): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Can't draw here");
  const font = displayFont();

  // Ground: ink with the orange glow the app uses.
  ctx.fillStyle = INK;
  ctx.fillRect(0, 0, W, H);
  const glow = ctx.createRadialGradient(W - 120, 80, 10, W - 120, 80, 620);
  glow.addColorStop(0, "rgba(255,106,51,0.45)");
  glow.addColorStop(1, "rgba(255,106,51,0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);

  // Header: mark, name, what this is.
  const [mark, operator] = await Promise.all([loadImage("/brand/todoku-192.png"), input.logo ? loadImage(input.logo) : Promise.resolve(null)]);
  if (mark) {
    ctx.save();
    roundRect(ctx, 72, 72, 88, 88, 24);
    ctx.clip();
    ctx.drawImage(mark, 72, 72, 88, 88);
    ctx.restore();
  }
  ctx.fillStyle = PAPER;
  ctx.font = `600 52px ${font}`;
  ctx.textBaseline = "middle";
  ctx.fillText("Todoku", 184, 118);
  ctx.font = `500 26px ui-monospace, SFMono-Regular, Menlo, monospace`;
  ctx.fillStyle = "rgba(242,239,233,0.6)";
  ctx.textAlign = "right";
  ctx.fillText("PAY WITH QIE", W - 72, 118);
  ctx.textAlign = "left";

  // The ask.
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "rgba(242,239,233,0.65)";
  ctx.font = `500 36px ${font}`;
  ctx.fillText("Please pay", 72, 270);
  ctx.fillStyle = PAPER;
  ctx.font = `700 150px ${font}`;
  ctx.fillText(fitText(ctx, input.amount, W - 144), 66, 410);

  // The bill, with its network's logo.
  let textX = 72;
  if (operator) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(72 + 38, 488, 38, 0, Math.PI * 2);
    ctx.fillStyle = "#ffffff";
    ctx.fill();
    ctx.clip();
    ctx.drawImage(operator, 72 + 6, 488 - 32, 64, 64);
    ctx.restore();
    textX = 72 + 76 + 22;
  }
  ctx.fillStyle = PAPER;
  ctx.font = `500 38px ${font}`;
  ctx.fillText(fitText(ctx, input.subtitle, W - textX - 72), textX, 502);
  if (input.note) {
    ctx.fillStyle = "rgba(242,239,233,0.7)";
    ctx.font = `italic 400 32px ${font}`;
    ctx.fillText(fitText(ctx, `“${input.note}”`, W - 144), 72, 580);
  }

  // The code: white card, round dots, solid corner squares (what scanners lock on to).
  const card = 600;
  const cx = (W - card) / 2;
  const cy = 630;
  ctx.fillStyle = "#ffffff";
  roundRect(ctx, cx, cy, card, card, 48);
  ctx.fill();
  const qr = create(input.url, { errorCorrectionLevel: "M" });
  const n = qr.modules.size;
  const pad = 48;
  const cell = (card - pad * 2) / n;
  const finder = (r: number, c: number) => (r < 7 && c < 7) || (r < 7 && c >= n - 7) || (r >= n - 7 && c < 7);
  ctx.fillStyle = INK;
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (!qr.modules.get(r, c) || finder(r, c)) continue;
      ctx.beginPath();
      ctx.arc(cx + pad + c * cell + cell / 2, cy + pad + r * cell + cell / 2, cell * 0.42, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  for (const [r, c] of [
    [0, 0],
    [0, n - 7],
    [n - 7, 0],
  ]) {
    const x = cx + pad + c * cell;
    const y = cy + pad + r * cell;
    ctx.fillStyle = INK;
    roundRect(ctx, x, y, cell * 7, cell * 7, cell * 1.8);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    roundRect(ctx, x + cell, y + cell, cell * 5, cell * 5, cell * 1.2);
    ctx.fill();
    ctx.fillStyle = INK;
    roundRect(ctx, x + cell * 2, y + cell * 2, cell * 3, cell * 3, cell);
    ctx.fill();
  }

  // How to pay it, and the link written out.
  ctx.textAlign = "center";
  ctx.fillStyle = PAPER;
  ctx.font = `600 34px ${font}`;
  ctx.fillText("Scan with any wallet camera, or open", W / 2, 1290 - 2);
  ctx.fillStyle = LIVE;
  ctx.font = `600 30px ui-monospace, SFMono-Regular, Menlo, monospace`;
  ctx.fillText(input.url.replace(/^https?:\/\//, ""), W / 2, 1290 + 40 - 8);

  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Can't make the picture"))), "image/png"));
}

/** Share the picture where the phone can (WhatsApp, Telegram, Photos…); else save it. */
export async function sharePayCard(blob: Blob, text: string): Promise<"shared" | "saved"> {
  const file = new File([blob], "todoku-pay.png", { type: "image/png" });
  if (typeof navigator !== "undefined" && navigator.canShare?.({ files: [file] })) {
    await navigator.share({ files: [file], text });
    return "shared";
  }
  const href = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = href;
  a.download = "todoku-pay.png";
  a.click();
  setTimeout(() => URL.revokeObjectURL(href), 2000);
  return "saved";
}
