import { autoRetry } from "@grammyjs/auto-retry";
import { type RunnerHandle, run, sequentialize } from "@grammyjs/runner";
import { and, desc, eq, gt, inArray, notInArray, sql } from "drizzle-orm";
import { Bot, type Context, InlineKeyboard } from "grammy";
import type { BotFullInfo, InlineKeyboardButton, InlineQueryResultArticle } from "grammy/types";
import { getAddress } from "viem";

import { TELEGRAM } from "@/config/constants";
import { serverEnv } from "@/config/env";
import { formatNaira, shortAddress } from "@/lib/format";
import { orderTitle, recipientLabel } from "@/lib/order-copy";
import { payLinkLines } from "@/lib/pay-link-copy";
import { db } from "@/server/db/client";
import { orders, payLinks } from "@/server/db/schema";
import { identityFor } from "@/server/identity/qie-id";
import { orderView } from "@/server/orders/view";
import { payLinkView } from "@/server/pay-links";

import { appLink, html, publicAppUrl } from "./api";
import { consumeLinkCode, unlinkChat, unlinkWallet, walletsForChat } from "./links";
import { remindLater } from "./notices";

/**
 * The Todoku bot (C15), polled by the worker (one poller per token). It never holds money: every payment happens in
 * the web app with the payer's wallet. What it does:
 * - `/start <code>` links the chat to the wallet that made the code on the website; plain `/start` says what it is.
 * - `/orders` the latest orders, `/pay` and `/ask` open the right screen, `/settings` disconnects wallets.
 * - "Remind me" buttons under notices; a pay link sent into any chat as a card (inline mode), which turns to
 *   "Paid" when someone pays it.
 */

const KINDS = [
  ["airtime", "📱 Airtime"],
  ["data", "📶 Data"],
  ["electricity", "⚡ Electricity"],
  ["tv", "📺 TV"],
  ["exam", "🎓 Exam PINs"],
] as const;

const STATUS_MARK: Record<string, string> = {
  released: "✅",
  delivered: "✅",
  refunded: "↩️",
  reclaimed: "↩️",
  needs_review: "🟠",
  failed: "🟠",
};

function servicesKeyboard(query = ""): InlineKeyboard {
  const keyboard = new InlineKeyboard();
  KINDS.forEach(([kind, label], i) => {
    keyboard.url(label, appLink(`/app/pay/${kind}${query}`));
    if (i % 2 === 1) keyboard.row();
  });
  return keyboard;
}

function homeKeyboard(): InlineKeyboard {
  return new InlineKeyboard()
    .url("Pay a bill", appLink("/app"))
    .text("My orders", "orders")
    .row()
    .switchInlineChosen("Send a pay link", { allow_user_chats: true, allow_group_chats: true });
}

function connectKeyboard(): InlineKeyboard {
  return new InlineKeyboard()
    .url("🔗 Connect wallet", appLink("/app/account?telegram=1"))
    .style("primary")
    .row()
    .url("Pay a bill", appLink("/app"))
    .url("Ask someone to pay", appLink("/app/ask"));
}

async function walletName(wallet: string): Promise<string> {
  const identity = await identityFor(getAddress(wallet)).catch(() => null);
  return identity?.qieName ?? shortAddress(getAddress(wallet));
}

async function welcome(ctx: Context): Promise<void> {
  const wallets = await walletsForChat(ctx.chat!.id);
  if (wallets.length === 0) {
    await ctx.reply(
      [
        "<b>Pay any bill with QIE.</b>",
        "Airtime, data, power and TV in Nigeria. If it doesn’t arrive, the money comes back on its own.",
        "",
        "Connect your wallet to get delivery notices and reminders here.",
      ].join("\n"),
      { parse_mode: "HTML", reply_markup: connectKeyboard() },
    );
    return;
  }
  const names = await Promise.all(wallets.map(walletName));
  await ctx.reply([`✅ <b>Connected</b> · ${names.map(html).join(", ")}`, "Delivery notices, refunds and reminders come here."].join("\n"), {
    parse_mode: "HTML",
    reply_markup: homeKeyboard(),
  });
}

async function ordersList(ctx: Context): Promise<void> {
  const wallets = await walletsForChat(ctx.chat!.id);
  if (wallets.length === 0) {
    await ctx.reply("Connect your wallet first, then your orders show here.", { reply_markup: connectKeyboard() });
    return;
  }
  const rows = await db()
    .select()
    .from(orders)
    .where(and(inArray(orders.payer, wallets), notInArray(orders.status, ["quoted", "expired", "awaiting_payment"])))
    .orderBy(desc(orders.createdAt))
    .limit(TELEGRAM.recentOrders);
  if (rows.length === 0) {
    await ctx.reply("No orders yet.", { reply_markup: servicesKeyboard() });
    return;
  }
  const lines = await Promise.all(
    rows.map(async (row) => {
      const view = await orderView(row);
      const to = recipientLabel(view);
      return `${STATUS_MARK[row.status] ?? "⏳"} ${html(`${orderTitle(view)} · ${formatNaira(view.amountLocal)}${to ? ` → ${to}` : ""}`)}`;
    }),
  );
  await ctx.reply(["<b>Your latest orders</b>", ...lines].join("\n"), {
    parse_mode: "HTML",
    reply_markup: new InlineKeyboard().url("All orders", appLink("/app/orders")),
  });
}

async function askMenu(ctx: Context): Promise<void> {
  const linked = (await walletsForChat(ctx.chat!.id)).length > 0;
  const keyboard = servicesKeyboard("?ask=1");
  if (linked) keyboard.row().switchInlineChosen("Send one you made", { allow_user_chats: true, allow_group_chats: true });
  await ctx.reply("<b>Ask someone to pay</b>\nPick the bill. You get a link anyone can pay with QIE.", { parse_mode: "HTML", reply_markup: keyboard });
}

/** The message's keyboard with the row holding `data` swapped for `row` (or dropped). */
function swapRow(ctx: Context, data: string, row: InlineKeyboardButton[] | null): InlineKeyboard {
  const rows = (ctx.callbackQuery?.message?.reply_markup?.inline_keyboard ?? []).flatMap((r) =>
    r.some((b) => "callback_data" in b && b.callback_data === data) ? (row ? [row] : []) : [r],
  );
  return InlineKeyboard.from(rows);
}

const choiceLabel = (days: number) => (days === 7 ? "1 week" : days === 30 ? "1 month" : `${days} days`);

function registerHandlers(bot: Bot): void {
  const dm = bot.chatType("private");

  dm.command("start", async (ctx) => {
    const payload = ctx.match.trim();
    if (payload === "ask") return askMenu(ctx);
    if (/^[A-Za-z0-9_-]{24,64}$/.test(payload)) {
      const wallet = await consumeLinkCode(payload, { id: ctx.chat.id, username: ctx.from?.username, firstName: ctx.from?.first_name });
      if (!wallet) {
        await ctx.reply("That connect link has expired. Make a new one on Todoku.", {
          reply_markup: new InlineKeyboard().url("Connect again", appLink("/app/account?telegram=1")),
        });
        return;
      }
      // A connect link someone else sent would tie this chat to their wallet: one tap undoes it.
      await ctx.reply(
        [`✅ <b>Connected to ${html(await walletName(wallet))}</b>`, "Delivery notices, refunds and reminders for this wallet come here now."].join("\n"),
        { parse_mode: "HTML", reply_markup: homeKeyboard().row().text("Not my wallet", `ul:${wallet}`) },
      );
      return;
    }
    return welcome(ctx);
  });

  dm.command("orders", ordersList);
  dm.command("pay", (ctx) => ctx.reply("<b>What are you paying for?</b>", { parse_mode: "HTML", reply_markup: servicesKeyboard() }));
  dm.command("ask", askMenu);
  dm.command("settings", async (ctx) => {
    const wallets = await walletsForChat(ctx.chat.id);
    if (wallets.length === 0) {
      await ctx.reply("No wallet is connected to this chat.", { reply_markup: connectKeyboard() });
      return;
    }
    const keyboard = new InlineKeyboard();
    for (const [i, wallet] of wallets.entries()) {
      if (i > 0) keyboard.row();
      keyboard.text(`Disconnect ${await walletName(wallet)}`, `ul:${wallet}`);
    }
    await ctx.reply("<b>Connected wallets</b>\nDisconnect one to stop its notices here.", { parse_mode: "HTML", reply_markup: keyboard });
  });
  dm.command("help", (ctx) =>
    ctx.reply(
      [
        "<b>Todoku</b> pays airtime, data, power and TV with QIE, and refunds on its own if a bill doesn’t arrive.",
        "",
        "/orders · your latest orders",
        "/pay · pay a bill",
        "/ask · ask someone to pay",
        "/settings · connected wallets",
        "",
        "Send a pay link into any chat: type @ and this bot’s name.",
      ].join("\n"),
      { parse_mode: "HTML", reply_markup: homeKeyboard() },
    ),
  );

  bot.callbackQuery("orders", async (ctx) => {
    await ctx.answerCallbackQuery();
    await ordersList(ctx);
  });
  bot.callbackQuery("noop", (ctx) => ctx.answerCallbackQuery());

  // "Remind me" opens the choices in place of its own row.
  bot.callbackQuery(/^rmc:([0-9a-f-]{36})$/, async (ctx) => {
    const orderId = ctx.match[1];
    const choices = TELEGRAM.remindChoicesDays.map((d) => InlineKeyboard.text(choiceLabel(d), `rm:${orderId}:${d}`));
    await ctx.answerCallbackQuery();
    await ctx.editMessageReplyMarkup({ reply_markup: swapRow(ctx, ctx.callbackQuery.data, choices) }).catch(() => undefined);
  });

  bot.callbackQuery(/^rm:([0-9a-f-]{36}):(\d{1,3})$/, async (ctx) => {
    const [, orderId, daysText] = ctx.match;
    const days = Number(daysText);
    if (!(TELEGRAM.remindChoicesDays as readonly number[]).includes(days)) return ctx.answerCallbackQuery();
    const at = await remindLater(orderId, await walletsForChat(ctx.chat!.id), days);
    if (!at) return ctx.answerCallbackQuery({ text: "This order isn’t followed here." });
    const label = at.toLocaleDateString("en-NG", { weekday: "short", day: "numeric", month: "short", timeZone: "Africa/Lagos" });
    await ctx.answerCallbackQuery({ text: `⏰ I’ll remind you on ${label}` });
    await ctx
      .editMessageReplyMarkup({ reply_markup: swapRow(ctx, ctx.callbackQuery.data, [InlineKeyboard.text(`⏰ Reminder · ${label}`, "noop")]) })
      .catch(() => undefined);
  });

  bot.callbackQuery(/^ul:(0x[0-9a-f]{40})$/, async (ctx) => {
    const wallet = ctx.match[1];
    if (!(await walletsForChat(ctx.chat!.id)).includes(wallet)) return ctx.answerCallbackQuery();
    await unlinkWallet(wallet);
    await ctx.answerCallbackQuery({ text: "Disconnected" });
    await ctx
      .editMessageText(`Disconnected ${html(await walletName(wallet))}. Its notices stop here.`, { parse_mode: "HTML" })
      .catch(() => undefined);
  });

  // Inline mode: "@bot" in any chat offers the pay links you made, as cards with a Pay button (C16).
  bot.on("inline_query", async (ctx) => {
    const wallets = await walletsForChat(ctx.from.id);
    if (wallets.length === 0) {
      await ctx.answerInlineQuery([], { cache_time: 0, is_personal: true, button: { text: "Connect your Todoku wallet", start_parameter: "connect" } });
      return;
    }
    const recent = await db()
      .select({ id: payLinks.id })
      .from(payLinks)
      .where(and(inArray(payLinks.requester, wallets), gt(payLinks.expiresAt, new Date())))
      .orderBy(desc(payLinks.createdAt))
      .limit(TELEGRAM.inlineLinks);
    const views = (await Promise.all(recent.map((r) => payLinkView(r.id)))).filter((v) => v?.status === "open");
    const results: InlineQueryResultArticle[] = views.map((view) => {
      const { subtitle } = payLinkLines(view!);
      const amount = formatNaira(view!.amountLocal);
      return {
        type: "article",
        id: view!.id,
        title: `Pay ${amount} · ${subtitle}`,
        description: view!.note ?? "Tap to send",
        ...(publicAppUrl() && view!.service.logo ? { thumbnail_url: appLink(`/logos/${view!.service.logo}`) } : {}),
        input_message_content: {
          message_text: [`🧾 <b>Please pay ${amount}</b>`, html(subtitle), view!.note ? `“${html(view!.note)}”` : ""].filter(Boolean).join("\n"),
          parse_mode: "HTML",
          link_preview_options: { is_disabled: true },
        },
        reply_markup: new InlineKeyboard().url(`Pay ${amount}`, appLink(`/p/${view!.id}`)).style("success"),
      };
    });
    await ctx.answerInlineQuery(results, { cache_time: 0, is_personal: true, button: { text: "Make a new pay link", start_parameter: "ask" } });
  });

  // Remember where each card went, so it can turn to "Paid".
  bot.on("chosen_inline_result", async (ctx) => {
    const { result_id: id, inline_message_id: inlineId } = ctx.chosenInlineResult;
    if (!inlineId) return;
    const wallets = await walletsForChat(ctx.from.id);
    if (wallets.length === 0) return;
    await db()
      .update(payLinks)
      .set({ telegramCards: sql`${payLinks.telegramCards} || ${JSON.stringify([inlineId])}::jsonb` })
      .where(and(eq(payLinks.id, id), inArray(payLinks.requester, wallets)));
  });

  // Blocked or stopped: nothing more goes to this chat.
  bot.on("my_chat_member", async (ctx) => {
    const status = ctx.myChatMember.new_chat_member.status;
    if (ctx.chat.type === "private" && (status === "kicked" || status === "left")) await unlinkChat(ctx.chat.id);
  });

  bot.catch((error) => {
    console.error("[telegram] update failed", error.error instanceof Error ? error.error.message : error.error);
  });
}

/** The bot with every handler installed (`botInfo` skips the getMe call, for tests). */
export function createTelegramBot(token: string, botInfo?: BotFullInfo): Bot {
  const bot = new Bot(token, botInfo ? { botInfo } : undefined);
  bot.api.config.use(autoRetry({ maxRetryAttempts: 3, maxDelaySeconds: 20 }));
  // Updates from one chat run in order; different chats run side by side.
  bot.use(sequentialize((ctx) => ctx.chat?.id.toString() ?? ctx.from?.id.toString()));
  registerHandlers(bot);
  return bot;
}

const RUN_OPTIONS = {
  runner: {
    fetch: { allowed_updates: ["message", "callback_query", "inline_query", "chosen_inline_result", "my_chat_member"] },
  },
} as const;

/**
 * Long polling in the worker, kept alive: the bot is initialised first (and the outcome logged), and if polling ever
 * stops (another poller's 409, a network failure the runner gives up on) the reason is logged and it starts again.
 * Null when no bot token is set.
 */
export function startTelegramBot(): { stop: () => Promise<void> } | null {
  const token = serverEnv().TELEGRAM_BOT_TOKEN;
  if (!token) return null;
  const bot = createTelegramBot(token);
  let runner: RunnerHandle | null = null;
  let stopped = false;
  let firstUpdate = true;
  bot.api.config.use(async (prev, method, payload, signal) => {
    const result = await prev(method, payload, signal);
    if (method === "getUpdates" && firstUpdate && result.ok && Array.isArray(result.result) && result.result.length > 0) {
      firstUpdate = false;
      console.log("[telegram] receiving updates");
    }
    return result;
  });

  const start = async (): Promise<void> => {
    if (stopped) return;
    try {
      await bot.init();
      console.log(`[telegram] @${bot.botInfo.username} ready, polling`);
      // Telegram refuses buttons that point at localhost: every reply with a button would fail.
      if (!publicAppUrl()) console.error("[telegram] NEXT_PUBLIC_APP_URL isn't a public https address here, so replies with buttons will fail");
      runner = run(bot, RUN_OPTIONS);
      await runner.task();
      if (!stopped) throw new Error("polling ended");
    } catch (error) {
      if (stopped) return;
      console.error("[telegram] polling stopped:", error instanceof Error ? error.message : error, "· retrying in 15 s");
      setTimeout(() => void start(), 15_000);
    }
  };
  void start();

  return {
    stop: async () => {
      stopped = true;
      if (runner?.isRunning()) await runner.stop();
    },
  };
}
