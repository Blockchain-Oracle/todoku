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
const address = z.string().regex(/^0x[0-9a-fA-F]{40}$/);

const serverSchema = z.object({
  DATABASE_URL: z.string().min(1),
  APP_ENV: appEnv.default("development"),
  /** Which QIE chain this deployment runs on: testnet for development and staging, mainnet for production. */
  QIE_NETWORK: z.enum(["mainnet", "testnet"]).default("mainnet"),
  /** Optional single RPC override (local development chain, or a private node). */
  QIE_RPC_URL: z.string().url().optional(),
  /**
   * Which KYC records QIE ID's public `verified` check reads. "sandbox" is QIE's test mode (`?mode=sandbox`);
   * production reads real KYC. Kept on production until QIE says how a test wallet becomes verified in sandbox.
   */
  QIE_ID_KYC_MODE: z.enum(["production", "sandbox"]).default("production"),

  // Bill providers (required from S02 / S14; optional until their stage ships).
  VTPASS_ENV: z.enum(["sandbox", "live"]).default("sandbox"),
  VTPASS_API_KEY: optionalSecret,
  VTPASS_PUBLIC_KEY: optionalSecret,
  VTPASS_SECRET_KEY: optionalSecret,
  FONBNK_ENV: z.enum(["sandbox", "live"]).default("sandbox"),
  FONBNK_CLIENT_ID: optionalSecret,
  FONBNK_SIGNATURE_SECRET: optionalSecret,
  FONBNK_WEBHOOK_SECRET: optionalSecret,
  /**
   * Fonbnk orders are made by Todoku's server for a recipient, so the IP it asks for is the server's own (Fonbnk
   * requires a valid one). Users are named by a pseudonymous email at this domain, one per paying wallet.
   */
  FONBNK_USER_IP: z.ipv4().default("84.46.247.92"),
  FONBNK_USER_EMAIL_DOMAIN: z.string().optional(),

  // Keys. The web app holds only the quote signer; the worker holds the operator and rewards keys.
  QUOTE_SIGNER_KEY: optionalSecret,
  OPERATOR_KEY: optionalSecret,
  REWARDS_KEY: optionalSecret,
  /** Pays each new account's free first bill into the escrow (S3); its own capped float, never the operator's. */
  WELCOME_KEY: optionalSecret,
  /**
   * Owns the naira feed and signs its updates on a lane of its own (its own nonce and lock), so a stuck feed
   * update never holds up a release or refund. Unset: the operator key signs them (local development).
   */
  FEED_KEY: optionalSecret,
  FONBNK_PAYOUT_KEY: optionalSecret,

  // Deployed contracts on the active network (set after S01 deploys them).
  ESCROW_ADDRESS: address.optional(),
  ESCROW_DEPLOY_BLOCK: z.coerce.bigint().optional(),
  NGN_FEED_ADDRESS: address.optional(),
  /** Testnet only: Todoku's stand-ins for QUSDC and the QIEDEX router (mainnet uses the real contracts). */
  QUSDC_ADDRESS: address.optional(),
  ROUTER_ADDRESS: address.optional(),

  // Sessions, encryption, operators.
  SESSION_SECRET: optionalSecret,
  PII_ENC_KEY: optionalSecret,
  OPS_WALLETS: z.string().optional(),

  /**
   * Try it from anywhere: the one number gifts go to, as `<serviceId>:<number>`, for example
   * `ng-airtime-mtn:08031234567`. Server-only; the app shows it as "Todoku demo line •••• 4567". Unset = no gifts.
   */
  DEMO_LINE: z
    .string()
    .regex(/^[a-z0-9-]+:\+?\d{10,14}$/)
    .optional(),

  // Telegram (add-on 7).
  TELEGRAM_BOT_TOKEN: optionalSecret,
  TELEGRAM_OPS_CHAT_ID: z.string().optional(),
  /** PayInboxFactory for this deployment's escrow (pay a bill by sending QIE to its own address, S4). */
  PAY_INBOX_FACTORY: address.optional(),
  /** Privy (passkey wallets and wallet sign-in): the app secret verifies identity tokens on the server. */
  PRIVY_APP_SECRET: z.string().optional(),
  /** Todoku Bridge's MCP server: its tools and card ride on Todoku's connector too (src/mcp/bridge.ts). */
  BRIDGE_MCP_URL: z
    .string()
    .url()
    // The shared key travels with every call: never over plain http, except to this machine in development.
    .refine((v) => v.startsWith("https://") || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//.test(v), "BRIDGE_MCP_URL must be https")
    .default("https://bridge.todokupay.xyz/mcp"),
  /** Shared with the bridge (its MCP_PEER_KEY): lets the bridge count each chat-app caller apart, not Todoku as one. */
  BRIDGE_MCP_KEY: optionalSecret,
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
  /** Privy app id: passkey accounts and every wallet sign in through it (S1, 29 Nov). */
  NEXT_PUBLIC_PRIVY_APP_ID: z.string().optional(),
  NEXT_PUBLIC_ESCROW_ADDRESS: address.optional(),
  NEXT_PUBLIC_QUSDC_ADDRESS: address.optional(),
  NEXT_PUBLIC_QIE_NETWORK: z.enum(["mainnet", "testnet"]).default("mainnet"),
  /** Optional single RPC for the browser (local development chain only). */
  NEXT_PUBLIC_QIE_RPC_URL: z.string().url().optional(),
});

export const clientEnv = clientSchema.parse({
  NEXT_PUBLIC_APP_ENV: process.env.NEXT_PUBLIC_APP_ENV,
  NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
  NEXT_PUBLIC_TELEGRAM_BOT: process.env.NEXT_PUBLIC_TELEGRAM_BOT,
  NEXT_PUBLIC_REOWN_PROJECT_ID: process.env.NEXT_PUBLIC_REOWN_PROJECT_ID || undefined,
  NEXT_PUBLIC_PRIVY_APP_ID: process.env.NEXT_PUBLIC_PRIVY_APP_ID || undefined,
  NEXT_PUBLIC_ESCROW_ADDRESS: process.env.NEXT_PUBLIC_ESCROW_ADDRESS || undefined,
  NEXT_PUBLIC_QUSDC_ADDRESS: process.env.NEXT_PUBLIC_QUSDC_ADDRESS || undefined,
  NEXT_PUBLIC_QIE_NETWORK: process.env.NEXT_PUBLIC_QIE_NETWORK || undefined,
  NEXT_PUBLIC_QIE_RPC_URL: process.env.NEXT_PUBLIC_QIE_RPC_URL || undefined,
});
