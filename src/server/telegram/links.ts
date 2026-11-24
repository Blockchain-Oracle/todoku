import { randomBytes } from "node:crypto";

import { and, eq, gt, inArray, isNull } from "drizzle-orm";

import { TELEGRAM } from "@/config/constants";
import { db } from "@/server/db/client";
import { telegramCodes, telegramLinks } from "@/server/db/schema";

/**
 * Linking a wallet to a Telegram chat (C15). The signed-in website asks for a one-time code; the code rides in
 * `t.me/<bot>?start=<code>`; pressing Start in that chat links it. Codes are single use and short-lived, and only a
 * signed-in session can make one, so a chat is never linked to a wallet its owner didn't sign in with.
 */

export interface TelegramChat {
  id: number;
  username?: string;
  firstName?: string;
}

export async function createLinkCode(wallet: string): Promise<{ code: string; expiresAt: Date }> {
  const code = randomBytes(24).toString("base64url"); // 32 characters, within Telegram's 64
  const expiresAt = new Date(Date.now() + TELEGRAM.codeTtlMinutes * 60_000);
  await db().insert(telegramCodes).values({ code, wallet: wallet.toLowerCase(), expiresAt });
  return { code, expiresAt };
}

/** Uses up a code and links its wallet to `chat`. Null when the code is unknown, used or expired. */
export async function consumeLinkCode(code: string, chat: TelegramChat): Promise<string | null> {
  return db().transaction(async (tx) => {
    const [row] = await tx
      .update(telegramCodes)
      .set({ usedAt: new Date() })
      .where(and(eq(telegramCodes.code, code), isNull(telegramCodes.usedAt), gt(telegramCodes.expiresAt, new Date())))
      .returning({ wallet: telegramCodes.wallet });
    if (!row) return null;
    const values = { chatId: String(chat.id), username: chat.username ?? null, firstName: chat.firstName ?? null, linkedAt: new Date() };
    await tx
      .insert(telegramLinks)
      .values({ wallet: row.wallet, ...values })
      .onConflictDoUpdate({ target: telegramLinks.wallet, set: values });
    return row.wallet;
  });
}

export async function linkFor(wallet: string) {
  const [row] = await db().select().from(telegramLinks).where(eq(telegramLinks.wallet, wallet.toLowerCase())).limit(1);
  return row ?? null;
}

/** The chats following any of these wallets (one per wallet). */
export async function chatsFor(wallets: string[]): Promise<{ wallet: string; chatId: string }[]> {
  const lower = [...new Set(wallets.map((w) => w.toLowerCase()))];
  if (lower.length === 0) return [];
  return db().select({ wallet: telegramLinks.wallet, chatId: telegramLinks.chatId }).from(telegramLinks).where(inArray(telegramLinks.wallet, lower));
}

export async function walletsForChat(chatId: number | string): Promise<string[]> {
  const rows = await db().select({ wallet: telegramLinks.wallet }).from(telegramLinks).where(eq(telegramLinks.chatId, String(chatId)));
  return rows.map((r) => r.wallet);
}

export async function unlinkWallet(wallet: string): Promise<void> {
  await db().delete(telegramLinks).where(eq(telegramLinks.wallet, wallet.toLowerCase()));
}

/** The person blocked the bot or asked to stop: nothing more goes to this chat. */
export async function unlinkChat(chatId: number | string): Promise<void> {
  await db().delete(telegramLinks).where(eq(telegramLinks.chatId, String(chatId)));
}
