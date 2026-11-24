/**
 * Sets up the Telegram bot's profile (C15) from its token: name, about text, description, commands, menu button,
 * inline mode (pay links sent into any chat) and the profile photo. Safe to run again.
 *
 *   pnpm tsx --env-file=$HOME/.config/todoku/keys.env scripts/telegram-setup.ts [--skip-photo]
 *
 * BotFather only (the bot's owner): the picture above "What can this bot do?" → public/brand/telegram-intro.jpg.
 */
import { autoRetry } from "@grammyjs/auto-retry";
import { Api, InputFile } from "grammy";

const SHORT = "Pay airtime, data, power and TV with QIE. If a bill doesn’t arrive, the money comes back on its own.";

const DESCRIPTION = [
  "Todoku pays Nigerian bills with QIE: airtime, data, electricity, TV and exam PINs.",
  "",
  "Your payment waits in an escrow on the QIE blockchain until the bill arrives. If it doesn’t, the money comes back on its own.",
  "",
  "Here you get:",
  "✅ delivery and refund notices",
  "⏰ reminders before TV or data runs out",
  "🧾 pay links you can send into any chat",
].join("\n");

const COMMANDS = [
  { command: "orders", description: "Your latest orders" },
  { command: "pay", description: "Pay a bill" },
  { command: "ask", description: "Ask someone to pay" },
  { command: "settings", description: "Connected wallets" },
  { command: "help", description: "What this bot does" },
];

async function main(): Promise<void> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) throw new Error("TELEGRAM_BOT_TOKEN is not set");
  if (SHORT.length > 120) throw new Error(`about text is ${SHORT.length} characters (max 120)`);
  if (DESCRIPTION.length > 512) throw new Error(`description is ${DESCRIPTION.length} characters (max 512)`);

  const api = new Api(token);
  // A new bot is rate-limited for a little while: wait out Telegram's retry_after instead of failing.
  api.config.use(autoRetry({ maxRetryAttempts: 5, maxDelaySeconds: 90 }));
  const me = await api.getMe();
  await api.setMyName("Todoku");
  await api.setMyShortDescription(SHORT);
  await api.setMyDescription(DESCRIPTION);
  await api.setMyCommands(COMMANDS);
  await api.setChatMenuButton({ menu_button: { type: "commands" } });
  // Inline mode: "@bot" in a chat offers your pay links; every chosen card is reported back, so it can turn to "Paid".
  await api.setMySettings({ supports_inline_queries: true, inline_query_placeholder: "Send a pay link", inline_feedback_share_denominator: 1 });
  if (!process.argv.includes("--skip-photo")) {
    await api.setMyProfilePhoto({ type: "static", photo: new InputFile("public/brand/telegram-avatar.jpg") });
  }
  console.log(`@${me.username} is set up. Use NEXT_PUBLIC_TELEGRAM_BOT=${me.username} in the app's env.`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
