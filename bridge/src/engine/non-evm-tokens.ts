import type { Token } from "./tokens";
import { NON_EVM_NATIVE, SOLANA_CHAIN_ID, TON_CHAIN_ID, TRON_CHAIN_ID } from "./vm";

/**
 * What can be sent from Solana, Tron and TON (Relay's verified currencies on those chains, 2026-11-29; logos are the
 * ones Relay lists). Relay's TON route takes native TON only.
 */
export const NON_EVM_TOKENS: readonly Token[] = [
  { chainId: SOLANA_CHAIN_ID, address: NON_EVM_NATIVE[SOLANA_CHAIN_ID], symbol: "SOL", name: "Solana", decimals: 9, logo: "https://upload.wikimedia.org/wikipedia/en/b/b9/Solana_logo.png" },
  { chainId: SOLANA_CHAIN_ID, address: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", symbol: "USDC", name: "USD Coin", decimals: 6, logo: "https://coin-images.coingecko.com/coins/images/6319/large/usdc.png?1696506694" },
  { chainId: SOLANA_CHAIN_ID, address: "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB", symbol: "USDT", name: "Tether USD", decimals: 6, logo: "https://coin-images.coingecko.com/coins/images/325/large/Tether.png?1696501661" },
  { chainId: TRON_CHAIN_ID, address: NON_EVM_NATIVE[TRON_CHAIN_ID], symbol: "TRX", name: "TRON", decimals: 6, logo: "https://assets.relay.link/icons/currencies/trx.png" },
  { chainId: TRON_CHAIN_ID, address: "TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t", symbol: "USDT", name: "Tether USD", decimals: 6, logo: "https://static.tronscan.org/production/logo/usdtlogo.png" },
  { chainId: TON_CHAIN_ID, address: NON_EVM_NATIVE[TON_CHAIN_ID], symbol: "TON", name: "Toncoin", decimals: 9, logo: "https://assets.relay.link/icons/currencies/ton.png" },
];
