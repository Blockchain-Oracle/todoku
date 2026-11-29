import { parseUnits } from "viem";

import { CHAINS, type ChainInfo } from "@/engine/chains";
import { NON_EVM_TOKENS } from "@/engine/non-evm-tokens";
import { QIE_SIDE } from "@/engine/pairs";
import { NATIVE, type Token } from "@/engine/tokens";
import { NON_EVM_NATIVE, vmOf } from "@/engine/vm";
import { popularTokens, searchTokens } from "@/server/tokens";

/**
 * Turning what a person (or a model) says into the bridge's exact tokens: "USDC" on "base" → Base's USDC contract.
 * Chains by key or name ("bsc", "BNB Chain"); tokens by symbol or address, from QIE's official list on QIE, the
 * Solana/Tron/TON list there, and the popular EVM tokens (then Relay's search) everywhere else.
 */

/** The chains a transfer can start or end on (Bitcoin is listed by the engine but not offered). */
export const BRIDGE_CHAINS = CHAINS.filter((c) => c.kind !== "btc");
export const CHAIN_KEYS = BRIDGE_CHAINS.map((c) => c.key) as [string, ...string[]];

const ALIASES: Record<string, string> = { bnb: "bsc", "bnb chain": "bsc", binance: "bsc", eth: "ethereum", mainnet: "ethereum", arb: "arbitrum", op: "optimism", matic: "polygon", avax: "avalanche", sol: "solana", trx: "tron" };

export function chainFor(name: string): ChainInfo | null {
  const key = name.trim().toLowerCase();
  const wanted = ALIASES[key] ?? key;
  return BRIDGE_CHAINS.find((c) => c.key === wanted || c.name.toLowerCase() === wanted || String(c.id) === wanted) ?? null;
}

export class ResolveError extends Error {}

/** One token on one chain, by symbol or address. Native coins by their symbol (ETH on Base, BNB, SOL, TRX, TON). */
export async function tokenFor(chain: ChainInfo, symbolOrAddress: string): Promise<Token> {
  const wanted = symbolOrAddress.trim();
  const lower = wanted.toLowerCase();
  const sameToken = (t: Token) => t.chainId === chain.id && (t.symbol.toLowerCase() === lower || t.address.toLowerCase() === lower);

  if (chain.key === "qie") {
    const found = QIE_SIDE.find(sameToken);
    if (found) return found;
    throw new ResolveError(`On QIE the bridge takes and delivers ${QIE_SIDE.map((t) => t.symbol).join(", ")}`);
  }
  if (vmOf(chain.id) !== "evm") {
    const found = NON_EVM_TOKENS.find(sameToken) ?? (lower === chain.native.symbol.toLowerCase() ? NON_EVM_TOKENS.find((t) => t.chainId === chain.id && t.address === NON_EVM_NATIVE[chain.id as keyof typeof NON_EVM_NATIVE]) : undefined);
    if (found) return found;
    throw new ResolveError(`From ${chain.name} the bridge takes ${NON_EVM_TOKENS.filter((t) => t.chainId === chain.id).map((t) => t.symbol).join(", ")}`);
  }
  if (lower === chain.native.symbol.toLowerCase()) {
    return { chainId: chain.id, address: NATIVE, symbol: chain.native.symbol, name: chain.native.name, decimals: chain.native.decimals, logo: chain.logo };
  }
  const popular = (await popularTokens()).find(sameToken);
  if (popular) return popular;
  const searched = (await searchTokens(wanted)).filter(sameToken);
  if (searched[0]) return searched[0];
  throw new ResolveError(`No ${wanted} on ${chain.name} that the bridge can route`);
}

/** "5" or "0.25" of this token, in its base units. */
export function baseUnits(amount: number | string, token: Token): string {
  // Trailing zeros go only after a decimal point: 10 of a token with no decimals stays 10.
  const fixed = typeof amount === "number" ? amount.toFixed(Math.min(token.decimals, 12)) : amount.trim();
  const text = fixed.includes(".") ? fixed.replace(/0+$/, "").replace(/\.$/, "") : fixed;
  if (!/^\d+(\.\d+)?$/.test(text)) throw new ResolveError("Give the amount as a number");
  const units = parseUnits(text, token.decimals);
  if (units <= 0n) throw new ResolveError("The amount must be more than zero");
  return units.toString();
}
