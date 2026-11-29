import { and, asc, desc, eq, isNotNull, isNull, lt, lte, ne, or, sql } from "drizzle-orm";
import { GrammyError, InlineKeyboard } from "grammy";
import { getAddress } from "viem";

import { TELEGRAM } from "@/config/constants";
import { serverEnv } from "@/config/env";
import { formatLocal, formatToken, shortAddress } from "@/lib/format";
import { qusdcSymbol } from "@/lib/network";
import { orderDetail, orderTitle, recipientLabel } from "@/lib/order-copy";
import { describePlan } from "@/lib/plans";
import { decrypt } from "@/server/crypto/pii";
import { db } from "@/server/db/client";
import { deliveries, payLinks, reminders, telegramMessages } from "@/server/db/schema";
import { openVault } from "@/server/delivery/vault";
import { identityFor } from "@/server/identity/qie-id";
import type { TelegramOpsJob } from "@/server/jobs/queues";
import { type OrderRow, orderById } from "@/server/orders/transition";
import { type OrderView, orderView } from "@/server/orders/view";
import type { DeliveryVault } from "@/server/providers/vtpass/outcome";
import { verifyRecipient } from "@/server/providers/vtpass/catalog";

import { appLink, html, publicAppUrl, telegramApi } from "./api";
import { chatsFor, linkFor, unlinkChat } from "./links";

/**
 * What Todoku says on Telegram: one message per moment that matters, the amount and the service on the first
 * line, one emoji as the status mark, the action as a button.
 *
 * - Delivered and refunded notices to the wallet that paid; "paid" to whoever asked with a pay link.
 * - A delivered notice is the receipt card itself (the public receipt's preview image) when the site is public.
 * - TV bouquets and data plans get a reminder before they run out; anything else can be reminded on request.
 * - Operators get needs-review, late-delivery, ticket and low-float alerts.
 */

const KIND_MARK: Record<string, string> = { airtime: "📱", data: "📶", electricity: "⚡", tv: "📺", exam: "🎓" };
const DAY = 86_400_000;

type Keyboard = InlineKeyboard;

/** "MTN airtime · 1.5GB · ₦1,000 → •••• 1111" */
function orderLineHtml(view: OrderView): string {
  const what = [orderTitle(view), orderDetail(view)].filter(Boolean).join(" · ");
  const to = recipientLabel(view);
  return html(`${what} · ${formatLocal(view.amountLocal, view.currency)}${to ? ` → ${to}` : ""}`);
}

function blocked(error: unknown): boolean {
  return error instanceof GrammyError && (error.error_code === 403 || /chat not found/i.test(error.description));
}

/** "1 Dec 2026", shown in each reader's own timezone by Telegram (`<tg-time>`). */
function dateHtml(at: Date, format = "D"): string {
  const fallback = at.toLocaleDateString("en-NG", { day: "numeric", month: "short", year: "numeric", timeZone: "Africa/Lagos" });
  return `<tg-time unix="${Math.floor(at.getTime() / 1000)}" format="${format}">${fallback}</tg-time>`;
}

/** Sends `text` (or the receipt card with `text` under it) and returns the message id; null when the chat is gone. */
async function deliver(
  chatId: string,
  text: string,
  keyboard: Keyboard,
  photoUrl?: string,
  options: { silent?: boolean; protect?: boolean } = {},
): Promise<number | null> {
  const api = telegramApi();
  if (!api) return null;
  const common = {
    parse_mode: "HTML" as const,
    reply_markup: keyboard,
    disable_notification: options.silent,
    protect_content: options.protect,
  };
  try {
    const message = photoUrl
      ? await api.sendPhoto(chatId, photoUrl, { ...common, caption: text })
      : await api.sendMessage(chatId, text, { ...common, link_preview_options: { is_disabled: true } });
    return message.message_id;
  } catch (error) {
    if (blocked(error)) {
      await unlinkChat(chatId);
      return null;
    }
    // A card Telegram couldn't fetch: say it in text instead.
    if (photoUrl && error instanceof GrammyError && error.error_code === 400) return deliver(chatId, text, keyboard, undefined, options);
    throw error;
  }
}

// ── Order notices ───────────────────────────────────────────────────────────────────────────────

function deliveredNotice(view: OrderView, autoReminder: boolean, forSomeoneElse: boolean): { text: string; keyboard: Keyboard } {
  const kind = view.service.kind;
  const headline = kind === "electricity" ? "Token ready" : kind === "exam" ? "PINs ready" : kind === "tv" ? "Subscription paid" : "Delivered";
  const lines = [`${KIND_MARK[kind] ?? "✅"} <b>${headline}</b>`, orderLineHtml(view)];
  if (view.testMode) lines.push("<i>Test mode: delivered by VTpass’s test system.</i>");
  if (view.hasToken) {
    lines.push(
      forSomeoneElse
        ? "It went to the person who asked, and to the phone on the bill."
        : kind === "exam"
          ? "Your PINs are on the order page."
          : "Your token is on the order page.",
    );
  }
  if (autoReminder) lines.push(kind === "tv" ? "⏰ I’ll remind you before it’s due." : "⏰ I’ll remind you before it runs out.");
  const keyboard = new InlineKeyboard()
    .url(view.hasToken ? (kind === "exam" ? "See PINs" : "See token") : "Receipt", appLink(`/app/orders/${view.id}`))
    .url("Buy again", appLink(`/app/pay/${kind}?again=${view.id}`));
  if (!autoReminder) keyboard.row().text("⏰ Remind me", `rmc:${view.id}`);
  return { text: lines.join("\n"), keyboard };
}

function refundedNotice(view: OrderView): { text: string; keyboard: Keyboard } {
  const back = `${formatToken(BigInt(view.amountQusdc), 6, 2)} ${qusdcSymbol}`;
  return {
    text: [`↩️ <b>Refunded</b>`, orderLineHtml(view), `It didn’t go through, so ${html(back)} is back in your wallet.`].join("\n"),
    keyboard: new InlineKeyboard()
      .url("Receipt", appLink(`/app/orders/${view.id}`))
      .url("Try again", appLink(`/app/pay/${view.service.kind}`)),
  };
}

async function payerName(payer: string): Promise<string> {
  const identity = await identityFor(getAddress(payer)).catch(() => null);
  return identity?.qieName ?? shortAddress(payer);
}

/**
 * Sends a status notice once per order, chat and audience. The row is claimed before sending, so a retried or
 * overlapping job finds it taken; a failed send releases it for the retry. A claim older than two minutes is a send
 * that crashed, and can be taken again.
 */
async function noticeOnce(
  order: OrderRow,
  chatId: string,
  audience: "payer" | "asker",
  send: () => Promise<number | null>,
): Promise<boolean> {
  const status = order.status;
  const sending = `sending:${status}`;
  const claimed = await db()
    .insert(telegramMessages)
    .values({ orderId: order.id, chatId, audience, messageId: 0, shown: sending })
    .onConflictDoUpdate({
      target: [telegramMessages.orderId, telegramMessages.chatId, telegramMessages.audience],
      set: { shown: sending, updatedAt: new Date() },
      setWhere: and(
        ne(telegramMessages.shown, status),
        or(ne(telegramMessages.shown, sending), lt(telegramMessages.updatedAt, new Date(Date.now() - 120_000))),
      ),
    })
    .returning({ orderId: telegramMessages.orderId });
  if (claimed.length === 0) return false;
  const row = and(eq(telegramMessages.orderId, order.id), eq(telegramMessages.chatId, chatId), eq(telegramMessages.audience, audience));
  let messageId: number | null;
  try {
    messageId = await send();
  } catch (error) {
    await db().update(telegramMessages).set({ shown: `failed:${status}`, updatedAt: new Date() }).where(row);
    throw error;
  }
  // Sent, or the chat is gone (nothing more to try): this notice is done either way.
  await db().update(telegramMessages).set({ messageId: messageId ?? 0, shown: status, updatedAt: new Date() }).where(row);
  return messageId !== null;
}

/** The token, key-change codes or PINs of a delivered order. */
async function vaultFor(orderId: string): Promise<DeliveryVault | null> {
  const [row] = await db()
    .select({ secretEnc: deliveries.secretEnc })
    .from(deliveries)
    .where(and(eq(deliveries.orderId, orderId), isNotNull(deliveries.secretEnc)))
    .orderBy(desc(deliveries.createdAt))
    .limit(1);
  return row?.secretEnc ? openVault(row.secretEnc) : null;
}

function vaultLines(vault: DeliveryVault): string[] {
  const lines: string[] = [];
  if (vault.kcts.length > 0) lines.push(`Enter these first: ${vault.kcts.map((k) => `<code>${html(k)}</code>`).join(" ")}`);
  if (vault.token) lines.push(`🔑 <code>${html(vault.token)}</code>`);
  for (const pin of vault.pins) lines.push(`🎫 PIN <code>${html(pin.pin)}</code>${pin.serial ? ` · serial <code>${html(pin.serial)}</code>` : ""}`);
  return lines;
}

/** TV bouquets and data plans: a reminder before they run out, for a wallet that follows on Telegram. */
async function planReminders(order: OrderRow, wallet: string): Promise<boolean> {
  let remindAt: Date | null = null;
  if (order.kind === "tv") {
    const months = order.quantity ?? 1;
    remindAt = new Date(Date.now() + (months * 30 - TELEGRAM.tvRemindDaysBefore) * DAY);
  } else if (order.kind === "data" && order.variationName) {
    const days = describePlan({ code: order.variationCode ?? "", name: order.variationName, amount: 0 }).validityDays;
    if (days && days >= 2) remindAt = new Date(Date.now() + days * DAY - TELEGRAM.planRemindHoursBefore * 3_600_000);
  }
  if (!remindAt) return false;
  await db()
    .insert(reminders)
    .values({ wallet: wallet.toLowerCase(), orderId: order.id, kind: order.kind === "tv" ? "tv_due" : "plan_end", remindAt })
    .onConflictDoNothing();
  return true;
}

/** The pay link's cards in Telegram chats turn to "Paid". */
async function markCardsPaid(order: OrderRow, view: OrderView, by: string): Promise<void> {
  const api = telegramApi();
  if (!api || !order.payLinkId) return;
  const [link] = await db().select({ cards: payLinks.telegramCards }).from(payLinks).where(eq(payLinks.id, order.payLinkId)).limit(1);
  for (const inlineId of link?.cards ?? []) {
    await api
      .editMessageTextInline(inlineId, `✅ <b>Paid</b> by ${html(by)}\n${orderLineHtml(view)}`, {
        parse_mode: "HTML",
        reply_markup: new InlineKeyboard().url("Receipt", appLink(`/r/${view.receiptSlug}`)),
      })
      .catch(() => undefined);
  }
}

const SETTLED = new Set(["released", "refunded", "reclaimed", "reversed", "delivered_after_refund", "expired"]);

/**
 * The `telegram.notify` job: tell whoever follows this order what happened. Queued just after the order moved to
 * `status`; if that move isn't visible yet (its transaction hasn't committed), the job fails and pg-boss retries it.
 */
export async function notifyOrder(orderId: string, status: string): Promise<{ sent: number } | null> {
  if (!telegramApi()) return null;
  const order = await orderById(orderId);
  if (!order) return null;
  if (order.status !== status) {
    if (SETTLED.has(order.status)) return null; // it has moved on since
    throw new Error(`order ${orderId} is ${order.status}, not ${status} yet`);
  }
  if (status !== "released" && status !== "refunded") return null;
  const view = await orderView(order);
  // The receipt card at a stable address (the page's own preview URL carries a build hash).
  const card = publicAppUrl() ? appLink(`/api/receipts/${view.receiptSlug}/card`) : undefined;
  let sent = 0;

  // The wallet that paid. A drop's payer is the funder: one claim isn't news to them.
  if (order.surface !== "drop") {
    for (const { wallet, chatId } of await chatsFor([order.owner ?? order.payer])) {
      const autoReminder = order.status === "released" && (await planReminders(order, wallet));
      const notice = order.status === "released" ? deliveredNotice(view, autoReminder, order.surface === "pay_link") : refundedNotice(view);
      if (await noticeOnce(order, chatId, "payer", () => deliver(chatId, notice.text, notice.keyboard, order.status === "released" ? card : undefined))) sent++;
    }
  }

  // Whoever asked for it with a pay link hears who paid.
  if (order.payLinkId && order.status === "released") {
    const [link] = await db().select({ requester: payLinks.requester }).from(payLinks).where(eq(payLinks.id, order.payLinkId)).limit(1);
    const by = await payerName(order.payer);
    await markCardsPaid(order, view, by);
    if (link?.requester && link.requester !== order.payer) {
      // The asker's bill: a token or PINs go to them too (the provider also texts the phone on the bill). Bearer
      // secrets, so this message can't be forwarded.
      const vault = view.hasToken ? await vaultFor(order.id) : null;
      for (const { chatId } of await chatsFor([link.requester])) {
        const text = [`🙌 <b>${html(by)} paid your bill</b>`, orderLineHtml(view), ...(vault ? vaultLines(vault) : [])].join("\n");
        const keyboard = new InlineKeyboard().url("Receipt", appLink(`/r/${view.receiptSlug}`));
        const send = () => deliver(chatId, text, keyboard, vault ? undefined : card, { protect: Boolean(vault) });
        if (await noticeOnce(order, chatId, "asker", send)) sent++;
      }
    }
  }
  return { sent };
}

// ── Reminders ───────────────────────────────────────────────────────────────────────────────────

function reminderMessage(kind: string, view: OrderView, due: Date | null): { text: string; keyboard: Keyboard } {
  const again = appLink(`/app/pay/${view.service.kind}?again=${view.id}`);
  const what = html(orderDetail(view) ?? orderTitle(view));
  const to = recipientLabel(view);
  const line2 = html(`${orderTitle(view)}${to ? ` → ${to}` : ""}`);
  if (kind === "tv_due") {
    return {
      text: [`📺 <b>${what} is due ${due ? dateHtml(due) : "soon"}</b>`, line2].join("\n"),
      keyboard: new InlineKeyboard().url("Renew", again).style("success").text("Later", `rmc:${view.id}`),
    };
  }
  if (kind === "plan_end") {
    return {
      text: [`📶 <b>Your ${what} runs out soon</b>`, line2].join("\n"),
      keyboard: new InlineKeyboard().url(`Buy again · ${formatLocal(view.amountLocal, view.currency)}`, again).style("success"),
    };
  }
  return {
    text: [`⏰ <b>Time to top up?</b>`, orderLineHtml(view)].join("\n"),
    keyboard: new InlineKeyboard().url(`Buy again · ${formatLocal(view.amountLocal, view.currency)}`, again).style("success").text("Later", `rmc:${view.id}`),
  };
}

/** "Remind me in N days" from a notice: one reminder per order, moved if set again. Null if the order isn't theirs. */
export async function remindLater(orderId: string, wallets: string[], days: number): Promise<Date | null> {
  const order = await orderById(orderId);
  if (!order || !wallets.includes(order.payer.toLowerCase())) return null;
  const remindAt = new Date(Date.now() + days * DAY);
  await db()
    .insert(reminders)
    .values({ wallet: order.payer.toLowerCase(), orderId, kind: "custom", remindAt })
    .onConflictDoUpdate({ target: [reminders.orderId, reminders.kind], set: { remindAt, sentAt: null, cancelledAt: null } });
  return remindAt;
}

/** The minute job: send what's due. A TV card is checked with the provider first, for its real due date. */
export async function sendDueReminders(): Promise<{ sent: number; moved: number } | null> {
  if (!telegramApi()) return null;
  const due = await db()
    .select()
    .from(reminders)
    .where(and(lte(reminders.remindAt, new Date()), isNull(reminders.sentAt), isNull(reminders.cancelledAt)))
    .orderBy(asc(reminders.remindAt))
    .limit(25);
  let sent = 0;
  let moved = 0;
  for (const reminder of due) {
    try {
      const outcome = await sendReminder(reminder);
      if (outcome === "sent") sent++;
      if (outcome === "moved") moved++;
    } catch (error) {
      console.warn("[telegram.reminders] failed", reminder.id, error instanceof Error ? error.message : error);
      // Try again next minute; after a few failures, stop trying.
      await db()
        .update(reminders)
        .set({
          attempts: sql`${reminders.attempts} + 1`,
          cancelledAt: reminder.attempts + 1 >= TELEGRAM.reminderAttempts ? new Date() : null,
        })
        .where(eq(reminders.id, reminder.id));
    }
  }
  return { sent, moved };
}

/** One due reminder: sent, moved to the real due date (TV), or dropped (nothing to send it to). */
async function sendReminder(reminder: typeof reminders.$inferSelect): Promise<"sent" | "moved" | "dropped"> {
  const [link, order] = await Promise.all([linkFor(reminder.wallet), orderById(reminder.orderId)]);
  if (!link || !order) {
    await db().update(reminders).set({ cancelledAt: new Date() }).where(eq(reminders.id, reminder.id));
    return "dropped";
  }
  let dueAt: Date | null = null;
  if (reminder.kind === "tv_due") {
    const verified = await verifyRecipient(order.providerServiceId, decrypt(order.recipientEnc)).catch(() => null);
    dueAt = verified?.dueDate ? new Date(`${verified.dueDate}T23:59:00+01:00`) : null;
    // Renewed elsewhere, or the bouquet runs longer than we guessed: wait for the real date.
    if (dueAt && dueAt.getTime() - Date.now() > (TELEGRAM.tvRemindDaysBefore + 1) * DAY) {
      await db()
        .update(reminders)
        .set({ remindAt: new Date(dueAt.getTime() - TELEGRAM.tvRemindDaysBefore * DAY) })
        .where(eq(reminders.id, reminder.id));
      return "moved";
    }
  }
  const message = reminderMessage(reminder.kind, await orderView(order), dueAt);
  const messageId = await deliver(link.chatId, message.text, message.keyboard);
  await db().update(reminders).set({ sentAt: new Date() }).where(eq(reminders.id, reminder.id));
  return messageId === null ? "dropped" : "sent";
}

// ── Operators ───────────────────────────────────────────────────────────────────────────────────

async function opsChats(): Promise<string[]> {
  const env = serverEnv();
  const wallets = (env.OPS_WALLETS ?? "").split(",").map((w) => w.trim()).filter(Boolean);
  const linked = (await chatsFor(wallets)).map((c) => c.chatId);
  return [...new Set([...(env.TELEGRAM_OPS_CHAT_ID ? [env.TELEGRAM_OPS_CHAT_ID] : []), ...linked])];
}

const OPS_HEADLINE: Record<TelegramOpsJob["kind"], string> = {
  needs_review: "🟠 <b>Needs review</b>",
  late_delivery: "🔴 <b>Delivered after a refund</b>",
  ticket: "🎫 <b>New support ticket</b>",
  float_low: "🪫 <b>Provider balance low</b>",
  reversed: "🔴 <b>Reversed after release: refund it from the treasury</b>",
};

/** The `telegram.ops` job. Internal details only go to operators, and can't be forwarded. */
export async function notifyOps(job: TelegramOpsJob): Promise<{ sent: number } | null> {
  if (!telegramApi()) return null;
  const chats = await opsChats();
  if (chats.length === 0) return null;
  const lines = [OPS_HEADLINE[job.kind]];
  const order = job.ref && job.kind !== "float_low" ? await orderById(job.ref) : null;
  if (order) lines.push(`${orderLineHtml(await orderView(order))} · <code>${order.id.slice(0, 8)}</code>`);
  if (job.detail) lines.push(html(job.detail));
  const keyboard = new InlineKeyboard().url("Open ops", appLink("/ops"));
  if (order) keyboard.url("Order", appLink(`/app/orders/${order.id}`));
  let sent = 0;
  for (const chatId of chats) {
    if ((await deliver(chatId, lines.join("\n"), keyboard, undefined, { protect: true })) !== null) sent++;
  }
  return { sent };
}
