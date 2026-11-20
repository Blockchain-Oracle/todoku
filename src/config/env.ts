import { z } from "zod";

/**
 * Environment variables, validated with zod.
 *
 * Server variables are parsed lazily on first use, so `next build` never needs runtime secrets.
 * Client variables must be read as literal `process.env.NEXT_PUBLIC_*` expressions so Next.js
 * can inline them at build time.
 */

const appEnv = z.enum(["development", "staging", "production"]);

const optionalSecret = z.string().min(1).optional();

const serverSchema = z.object({
  DATABASE_URL: z.string().min(1),
  APP_ENV: appEnv.default("development"),

  // Bill providers (required from S02 / S14; optional until their stage ships).
  VTPASS_ENV: z.enum(["sandbox", "live"]).default("sandbox"),
  VTPASS_API_KEY: optionalSecret,
  VTPASS_PUBLIC_KEY: optionalSecret,
  VTPASS_SECRET_KEY: optionalSecret,
  FONBNK_ENV: z.enum(["sandbox", "live"]).default("sandbox"),
  FONBNK_CLIENT_ID: optionalSecret,
  FONBNK_SIGNATURE_SECRET: optionalSecret,
  FONBNK_WEBHOOK_SECRET: optionalSecret,

  // Keys. The web app holds only the quote signer; the worker holds the operator and rewards keys.
  QUOTE_SIGNER_KEY: optionalSecret,
  OPERATOR_KEY: optionalSecret,
  REWARDS_KEY: optionalSecret,
  FONBNK_PAYOUT_KEY: optionalSecret,

  // Deployed contracts on QIE mainnet (set after S01 deploys them).
  ESCROW_ADDRESS: z.string().regex(/^0x[0-9a-fA-F]{40}$/).optional(),
  ESCROW_DEPLOY_BLOCK: z.coerce.bigint().optional(),
  NGN_FEED_ADDRESS: z.string().regex(/^0x[0-9a-fA-F]{40}$/).optional(),

  // Sessions, encryption, operators.
  SESSION_SECRET: optionalSecret,
  PII_ENC_KEY: optionalSecret,
  OPS_WALLETS: z.string().optional(),

  // Telegram (add-on 7).
  TELEGRAM_BOT_TOKEN: optionalSecret,
  TELEGRAM_OPS_CHAT_ID: z.string().optional(),
});

export type ServerEnv = z.infer<typeof serverSchema>;

let cachedServerEnv: ServerEnv | undefined;

export function serverEnv(): ServerEnv {
  if (!cachedServerEnv) {
    const parsed = serverSchema.safeParse(process.env);
    if (!parsed.success) {
      const issues = parsed.error.issues
        .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
        .join("; ");
      throw new Error(`Invalid server environment: ${issues}`);
    }
    cachedServerEnv = parsed.data;
  }
  return cachedServerEnv;
}

const clientSchema = z.object({
  NEXT_PUBLIC_APP_ENV: appEnv.default("development"),
  NEXT_PUBLIC_APP_URL: z.string().url().default("http://localhost:3000"),
  NEXT_PUBLIC_TELEGRAM_BOT: z.string().optional(),
  NEXT_PUBLIC_REOWN_PROJECT_ID: z.string().optional(),
  NEXT_PUBLIC_ESCROW_ADDRESS: z.string().regex(/^0x[0-9a-fA-F]{40}$/).optional(),
});

export const clientEnv = clientSchema.parse({
  NEXT_PUBLIC_APP_ENV: process.env.NEXT_PUBLIC_APP_ENV,
  NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
  NEXT_PUBLIC_TELEGRAM_BOT: process.env.NEXT_PUBLIC_TELEGRAM_BOT,
  NEXT_PUBLIC_REOWN_PROJECT_ID: process.env.NEXT_PUBLIC_REOWN_PROJECT_ID,
  NEXT_PUBLIC_ESCROW_ADDRESS: process.env.NEXT_PUBLIC_ESCROW_ADDRESS || undefined,
});
