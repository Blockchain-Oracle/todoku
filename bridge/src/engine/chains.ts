import { QIE_CHAIN_ID, QIE_EXPLORER_URL } from "@/config/qie";

/**
 * One config per chain (Uniswap's pattern, context/bridge/06 §12 #1): every badge, explorer link and timer reads
 * from here. Ids are Relay's chain ids (EVM chains keep their own); Relay's list is the source of truth for non-EVM
 * ids (context/bridge/09 §1: Solana 792703809, Tron 728126428, TON 224235520, Bitcoin 8253038).
 */

export type ChainKind = "evm" | "svm" | "tvm" | "ton" | "btc";

export interface ChainInfo {
  id: number;
  key: string;
  name: string;
  kind: ChainKind;
  /** The coin that pays this chain's network fees. */
  native: { symbol: string; name: string; decimals: number };
  /** Relay serves a logo per chain; QIE's is our own file. */
  logo: string;
  explorer: string;
  /** Path segment for a transaction on the explorer. */
  txPath: string;
  /** DefiLlama price key for the native coin. */
  nativePriceKey: string;
  /** DefiLlama chain prefix for token prices ("base:0x…"), when it prices this chain's tokens. */
  llamaChain?: string;
  /** Average block time, for honest timers. */
  blockMs: number;
  /** Shown in the picker's chain chips, in this order when the wallet holds nothing. */
  order: number;
}

const relayLogo = (id: number) => `https://assets.relay.link/icons/${id}/light.png`;

export const CHAINS: readonly ChainInfo[] = [
  { id: 1, key: "ethereum", name: "Ethereum", kind: "evm", native: { symbol: "ETH", name: "Ether", decimals: 18 }, logo: relayLogo(1), explorer: "https://etherscan.io", txPath: "/tx/", nativePriceKey: "coingecko:ethereum", llamaChain: "ethereum", blockMs: 12_000, order: 2 },
  { id: 56, key: "bsc", name: "BNB Chain", kind: "evm", native: { symbol: "BNB", name: "BNB", decimals: 18 }, logo: relayLogo(56), explorer: "https://bscscan.com", txPath: "/tx/", nativePriceKey: "coingecko:binancecoin", llamaChain: "bsc", blockMs: 750, order: 3 },
  { id: 8453, key: "base", name: "Base", kind: "evm", native: { symbol: "ETH", name: "Ether", decimals: 18 }, logo: relayLogo(8453), explorer: "https://basescan.org", txPath: "/tx/", nativePriceKey: "coingecko:ethereum", llamaChain: "base", blockMs: 2_000, order: 1 },
  { id: 42161, key: "arbitrum", name: "Arbitrum", kind: "evm", native: { symbol: "ETH", name: "Ether", decimals: 18 }, logo: relayLogo(42161), explorer: "https://arbiscan.io", txPath: "/tx/", nativePriceKey: "coingecko:ethereum", llamaChain: "arbitrum", blockMs: 250, order: 4 },
  { id: 10, key: "optimism", name: "Optimism", kind: "evm", native: { symbol: "ETH", name: "Ether", decimals: 18 }, logo: relayLogo(10), explorer: "https://optimistic.etherscan.io", txPath: "/tx/", nativePriceKey: "coingecko:ethereum", llamaChain: "optimism", blockMs: 2_000, order: 5 },
  { id: 137, key: "polygon", name: "Polygon", kind: "evm", native: { symbol: "POL", name: "POL", decimals: 18 }, logo: relayLogo(137), explorer: "https://polygonscan.com", txPath: "/tx/", nativePriceKey: "coingecko:polygon-ecosystem-token", llamaChain: "polygon", blockMs: 2_000, order: 6 },
  { id: 43114, key: "avalanche", name: "Avalanche", kind: "evm", native: { symbol: "AVAX", name: "Avalanche", decimals: 18 }, logo: relayLogo(43114), explorer: "https://snowtrace.io", txPath: "/tx/", nativePriceKey: "coingecko:avalanche-2", llamaChain: "avax", blockMs: 2_000, order: 7 },
  { id: QIE_CHAIN_ID, key: "qie", name: "QIE", kind: "evm", native: { symbol: "QIE", name: "QIE", decimals: 18 }, logo: "/tokens/qie.webp", explorer: QIE_EXPLORER_URL, txPath: "/tx/", nativePriceKey: "coingecko:qie", blockMs: 3_600, order: 0 },
  { id: 792703809, key: "solana", name: "Solana", kind: "svm", native: { symbol: "SOL", name: "Solana", decimals: 9 }, logo: relayLogo(792703809), explorer: "https://solscan.io", txPath: "/tx/", nativePriceKey: "coingecko:solana", llamaChain: "solana", blockMs: 400, order: 8 },
  { id: 728126428, key: "tron", name: "Tron", kind: "tvm", native: { symbol: "TRX", name: "TRON", decimals: 6 }, logo: relayLogo(728126428), explorer: "https://tronscan.org/#", txPath: "/transaction/", nativePriceKey: "coingecko:tron", llamaChain: "tron", blockMs: 3_000, order: 9 },
  { id: 224235520, key: "ton", name: "TON", kind: "ton", native: { symbol: "TON", name: "Toncoin", decimals: 9 }, logo: "https://assets.relay.link/icons/currencies/ton.png" /* Relay's TON chain icon 403s (2026-11-29) */, explorer: "https://tonviewer.com", txPath: "/transaction/", nativePriceKey: "coingecko:the-open-network", blockMs: 5_000, order: 10 },
  { id: 8253038, key: "bitcoin", name: "Bitcoin", kind: "btc", native: { symbol: "BTC", name: "Bitcoin", decimals: 8 }, logo: relayLogo(8253038), explorer: "https://mempool.space", txPath: "/tx/", nativePriceKey: "coingecko:bitcoin", blockMs: 600_000, order: 11 },
] as const;

const byId = new Map(CHAINS.map((c) => [c.id, c]));

export function chainById(id: number): ChainInfo {
  const chain = byId.get(id);
  if (!chain) throw new Error(`Unknown chain ${id}`);
  return chain;
}

export function findChain(id: number): ChainInfo | undefined {
  return byId.get(id);
}

/** EVM chains a single EVM wallet connection covers (sources, plus QIE). */
export const EVM_CHAINS = CHAINS.filter((c) => c.kind === "evm");
export const EVM_SOURCE_CHAINS = EVM_CHAINS.filter((c) => c.id !== QIE_CHAIN_ID);

export function txUrl(chainId: number, hash: string): string {
  const chain = chainById(chainId);
  return `${chain.explorer}${chain.txPath}${hash}`;
}
