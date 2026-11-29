import { QIE_CONTRACTS } from "./chain";

/**
 * Every official token on QIE a person can hold (QIE's bridge list), with what each can do in Todoku. QIE and QUSDC
 * pay bills; WQIE unwraps into QIE in one step; the bridged coins (they can't pay gas on QIE) swap to QIE through
 * Todoku Bridge. Each holding shows its fix where it can't pay (rule 4, context/product-fidelity/product.md).
 */

export type HoldingUse = "pays" | "unwrap" | "swap";

export interface QieToken {
  symbol: string;
  name: string;
  /** null = native QIE. */
  address: `0x${string}` | null;
  decimals: number;
  logo: string;
  use: HoldingUse;
  /** How it's valued: QIE's price (QIEDEX), one dollar, or a QIE Oracle feed. */
  price: "qie" | "usd" | "bnb" | "eth";
}

export const QIE_TOKENS: readonly QieToken[] = [
  { symbol: "QIE", name: "QIE", address: null, decimals: 18, logo: "/logos/qie-mark.png", use: "pays", price: "qie" },
  { symbol: "QUSDC", name: "QIE USD Coin", address: QIE_CONTRACTS.qusdc as `0x${string}`, decimals: 6, logo: "/logos/qusdc.png", use: "pays", price: "usd" },
  { symbol: "WQIE", name: "Wrapped QIE", address: QIE_CONTRACTS.wqie as `0x${string}`, decimals: 18, logo: "/logos/qie-mark.png", use: "unwrap", price: "qie" },
  { symbol: "WBNB", name: "BNB bridged to QIE", address: QIE_CONTRACTS.wbnb as `0x${string}`, decimals: 18, logo: "https://assets.relay.link/icons/currencies/bnb.png", use: "swap", price: "bnb" },
  { symbol: "WETH", name: "ETH bridged to QIE", address: QIE_CONTRACTS.wethBridged as `0x${string}`, decimals: 18, logo: "https://assets.relay.link/icons/currencies/eth.png", use: "swap", price: "eth" },
  { symbol: "wUSDC.eth", name: "USDC bridged to QIE", address: QIE_CONTRACTS.wusdcEth as `0x${string}`, decimals: 6, logo: "https://coin-images.coingecko.com/coins/images/6319/large/usdc.png", use: "swap", price: "usd" },
  { symbol: "wUSDT.eth", name: "USDT bridged to QIE", address: QIE_CONTRACTS.wusdtEth as `0x${string}`, decimals: 6, logo: "https://coin-images.coingecko.com/coins/images/325/large/Tether.png", use: "swap", price: "usd" },
];
