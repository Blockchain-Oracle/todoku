import { zeroAddress } from "viem";

import { QIE_CHAIN_ID, QIE_CONTRACTS } from "@/config/qie";

import { BSC_LANE, ETH_LANE } from "./lanes";
import { isNonEvmNative } from "./vm";

/** A token on a chain. Natives use the zero address (Relay's convention). */
export interface Token {
  chainId: number;
  address: string;
  symbol: string;
  name: string;
  decimals: number;
  logo?: string;
  /** QIE's own, from QIE's official lists: never replaced by a third-party list. */
  official?: boolean;
  /** A wrapped coin (WQIE): drawn with a dashed ring so it never looks like the coin itself. */
  wrapped?: boolean;
}

export const NATIVE = zeroAddress;

export function tokenKey(t: Pick<Token, "chainId" | "address">): string {
  return `${t.chainId}:${t.address.toLowerCase()}`;
}

/** The chain's own coin: the zero address on EVM chains (Relay's convention), Relay's ids on Solana, Tron and TON. */
export function isNative(t: Pick<Token, "address">): boolean {
  return t.address.toLowerCase() === NATIVE || isNonEvmNative(t.address);
}

/**
 * QIE's own tokens, from QIE's official pages (context/03-defi-and-payments/wqie-bridges-and-tokens.md).
 * These override any third-party list: LI.FI marks the unofficial Ethereum 0x775A… as verified (context/bridge/02 fact 7).
 */
export const QIE_FAMILY: readonly Token[] = [
  { chainId: QIE_CHAIN_ID, address: NATIVE, symbol: "QIE", name: "QIE", decimals: 18, logo: "/tokens/qie.webp", official: true },
  { chainId: QIE_CHAIN_ID, address: QIE_CONTRACTS.qusdc, symbol: "QUSDC", name: "QIE USD Coin", decimals: 6, logo: "/tokens/qusdc.webp", official: true },
  { chainId: QIE_CHAIN_ID, address: QIE_CONTRACTS.wqie, symbol: "WQIE", name: "Wrapped QIE", decimals: 18, logo: "/tokens/qie.webp", official: true, wrapped: true },
  { chainId: 56, address: BSC_LANE.bscWqie, symbol: "WQIE", name: "Wrapped QIE", decimals: 18, logo: "/tokens/qie.webp", official: true, wrapped: true },
  { chainId: 1, address: ETH_LANE.ethWqie, symbol: "WQIE", name: "Wrapped QIE", decimals: 18, logo: "/tokens/qie.webp", official: true, wrapped: true },
];

/** Wrapped assets QIE's bridge mints on QIE, which can't pay gas there; rescue sends them home. */
export const QIE_RESCUE_TOKENS: readonly Token[] = [
  { chainId: QIE_CHAIN_ID, address: QIE_CONTRACTS.wbnb, symbol: "WBNB", name: "BNB bridged to QIE", decimals: 18 },
  { chainId: QIE_CHAIN_ID, address: QIE_CONTRACTS.wethBridged, symbol: "WETH", name: "ETH bridged to QIE", decimals: 18 },
  { chainId: QIE_CHAIN_ID, address: QIE_CONTRACTS.wusdcEth, symbol: "wUSDC.eth", name: "USDC bridged to QIE", decimals: 6 },
  { chainId: QIE_CHAIN_ID, address: QIE_CONTRACTS.wusdtEth, symbol: "wUSDT.eth", name: "USDT bridged to QIE", decimals: 6 },
];

/** Look-alikes that third-party lists carry; never shown (rule 7). */
export const HIDDEN_LOOKALIKES = new Set([
  `1:${BSC_LANE.bscWqie.toLowerCase()}`, // 0x775A… on Ethereum is an old contract QIE disowns
  `${QIE_CHAIN_ID}:0x883e3098ef144f91818037936a722b8bd448074b`, // a second "Wrapped QIE" on QIE, not on any official list
]);

const OFFICIAL_BY_KEY = new Map(QIE_FAMILY.map((t) => [tokenKey(t), t]));

/** Applies the QIE-family overrides to a third-party token, or drops a look-alike. */
export function normaliseToken(t: Token): Token | null {
  const key = tokenKey(t);
  if (HIDDEN_LOOKALIKES.has(key)) return null;
  return OFFICIAL_BY_KEY.get(key) ?? t;
}
