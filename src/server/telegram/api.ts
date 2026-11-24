import { autoRetry } from "@grammyjs/auto-retry";
import { Api } from "grammy";

import { clientEnv, serverEnv } from "@/config/env";

/**
 * Telegram (C15): one Bot API client for every send and edit, with grammY's auto-retry (waits out 429s and retries
 * 5xx). Only the worker polls for updates; anything else only sends. Null when no bot token is set: every Telegram
 * feature then stays off without errors.
 */

type TelegramGlobals = { __todokuTelegramApi?: Api | null };
const globals = globalThis as unknown as TelegramGlobals;

export function telegramApi(): Api | null {
  if (globals.__todokuTelegramApi !== undefined) return globals.__todokuTelegramApi;
  const token = serverEnv().TELEGRAM_BOT_TOKEN;
  if (!token) return (globals.__todokuTelegramApi = null);
  const api = new Api(token);
  api.config.use(autoRetry({ maxRetryAttempts: 3, maxDelaySeconds: 20 }));
  return (globals.__todokuTelegramApi = api);
}

export function telegramConfigured(): boolean {
  return Boolean(serverEnv().TELEGRAM_BOT_TOKEN && clientEnv.NEXT_PUBLIC_TELEGRAM_BOT);
}

/** The bot's @username, without the @ (it's public: it goes into t.me links). */
export function botUsername(): string | null {
  return clientEnv.NEXT_PUBLIC_TELEGRAM_BOT?.replace(/^@/, "") || null;
}

/** An absolute link into the web app, for buttons. */
export function appLink(path: string): string {
  return `${clientEnv.NEXT_PUBLIC_APP_URL}${path}`;
}

/** What the website knows about Telegram for the signed-in wallet. */
export interface TelegramStatus {
  configured: boolean;
  bot: string | null;
  linked: { username: string | null; firstName: string | null } | null;
}

/** Telegram can fetch images only from a public https address (not localhost). */
export function publicAppUrl(): boolean {
  return clientEnv.NEXT_PUBLIC_APP_URL.startsWith("https://");
}

/** Safe for Telegram's HTML parse mode. */
export function html(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
