import { z } from "zod";

/**
 * Environment variables, validated with zod (pattern copied from Todoku's src/config/env.ts).
 * Server variables are parsed lazily on first use, so `next build` never needs runtime secrets.
 * Client variables are read as literal `process.env.NEXT_PUBLIC_*` expressions so Next can inline them.
 */

const optionalSecret = z.string().min(1).optional();
const hexKey = z.string().regex(/^0x[0-9a-fA-F]{64}$/);

const serverSchema = z.object({
  DATABASE_URL: z.string().min(1),
  /** Router keys (server only; the browser never sees them). */
  RELAY_API_KEY: optionalSecret,
  LIFI_API_KEY: optionalSecret,
  /** The fee-cover (drip) wallet: one key, one chain-scoped ledger (its Tron address is the same key). */
  DRIP_KEY: hexKey.optional(),
  /** Shared with Todoku (its BRIDGE_MCP_KEY): Todoku's connector names the chat-app caller behind each MCP call. */
  MCP_PEER_KEY: optionalSecret,
  /** The fee-cover wallet on Solana: the secret key as a JSON array (servers), or a file holding it (local). */
  DRIP_SOLANA_SECRET: optionalSecret,
  DRIP_SOLANA_KEYPAIR_FILE: optionalSecret,
  /** Send-only ops alerts through Todoku's bot (no second poller). */
  TELEGRAM_BOT_TOKEN: optionalSecret,
  TELEGRAM_OPS_CHAT_ID: z.string().optional(),
  /** Fee cover off on these chains (comma-separated chain ids): the kill switch. */
  DRIP_DISABLED_CHAINS: z.string().optional(),
  /** Ops-only overrides for walking refusals on mainnet (JSON, e.g. {"ethLaneLeftQie":10}). */
  OPS_OVERRIDE: z.string().optional(),
});

export type ServerEnv = z.infer<typeof serverSchema>;

let cachedServerEnv: ServerEnv | undefined;

export function serverEnv(): ServerEnv {
  if (!cachedServerEnv) {
    const parsed = serverSchema.safeParse(process.env);
    if (!parsed.success) {
      const issues = parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`).join("; ");
      throw new Error(`Invalid server environment: ${issues}`);
    }
    cachedServerEnv = parsed.data;
  }
  return cachedServerEnv;
}

const clientSchema = z.object({
  NEXT_PUBLIC_APP_URL: z.string().url().default("http://localhost:3020"),
  /** Todoku itself (links back: pay a bill with the QIE that just landed). */
  NEXT_PUBLIC_TODOKU_URL: z.string().url().default("https://todokupay.xyz"),
  NEXT_PUBLIC_REOWN_PROJECT_ID: z.string().optional(),
});

export const clientEnv = clientSchema.parse({
  NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL || undefined,
  NEXT_PUBLIC_TODOKU_URL: process.env.NEXT_PUBLIC_TODOKU_URL || undefined,
  NEXT_PUBLIC_REOWN_PROJECT_ID: process.env.NEXT_PUBLIC_REOWN_PROJECT_ID || undefined,
});
