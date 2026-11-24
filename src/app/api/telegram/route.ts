import { connection } from "next/server";

import { sessionAddress } from "@/server/auth/session";
import { clientIp, rateLimit } from "@/server/rate-limit";
import { type TelegramStatus, botUsername, telegramConfigured } from "@/server/telegram/api";
import { createLinkCode, linkFor, unlinkWallet } from "@/server/telegram/links";

/**
 * /api/telegram (C15), for the signed-in wallet. GET: is the bot set up, and is this wallet connected (to whom).
 * POST: a one-time connect link (`t.me/<bot>?start=<code>`). DELETE: disconnect.
 */

export async function GET() {
  await connection();
  const wallet = await sessionAddress();
  const link = wallet && telegramConfigured() ? await linkFor(wallet) : null;
  const status: TelegramStatus = {
    configured: telegramConfigured(),
    bot: botUsername(),
    linked: link ? { username: link.username, firstName: link.firstName } : null,
  };
  return Response.json(status, { headers: { "cache-control": "no-store" } });
}

export async function POST(request: Request) {
  await connection();
  const wallet = await sessionAddress();
  if (!wallet) return Response.json({ error: "signed_out" }, { status: 401 });
  const bot = botUsername();
  if (!telegramConfigured() || !bot) return Response.json({ error: "not_configured" }, { status: 503 });
  const limited = rateLimit(`telegram-code:${clientIp(request)}`, 10, 10 * 60_000);
  if (!limited.ok) return Response.json({ error: "slow_down" }, { status: 429 });
  const { code, expiresAt } = await createLinkCode(wallet);
  return Response.json({ url: `https://t.me/${bot}?start=${code}`, expiresAt: expiresAt.toISOString() }, { headers: { "cache-control": "no-store" } });
}

export async function DELETE() {
  await connection();
  const wallet = await sessionAddress();
  if (!wallet) return Response.json({ error: "signed_out" }, { status: 401 });
  await unlinkWallet(wallet);
  return Response.json({ ok: true });
}
