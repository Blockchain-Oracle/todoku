import { type Chain } from "viem";
import { arbitrum, avalanche, base, bsc, mainnet, optimism, polygon } from "viem/chains";

import { qieMainnet } from "./qie";

/**
 * Public RPCs per EVM chain, best first (context/bridge/07-stack-and-infra.md §5: publicnode and the official
 * endpoints answered batch + CORS on 2026-11-29; llamarpc, Ankr and polygon-rpc failed and are left out).
 * One list for the browser and the server, so every chain the card offers is one the server can check.
 */
export const RPC_URLS: Record<number, readonly string[]> = {
  1: ["https://ethereum-rpc.publicnode.com", "https://eth.drpc.org"],
  56: ["https://bsc-rpc.publicnode.com", "https://bsc-dataseed.bnbchain.org"],
  8453: ["https://base-rpc.publicnode.com", "https://mainnet.base.org"],
  42161: ["https://arbitrum-one-rpc.publicnode.com", "https://arb1.arbitrum.io/rpc"],
  10: ["https://optimism-rpc.publicnode.com", "https://mainnet.optimism.io"],
  137: ["https://polygon-bor-rpc.publicnode.com"],
  43114: ["https://avalanche-c-chain-rpc.publicnode.com", "https://api.avax.network/ext/bc/C/rpc"],
  1990: qieMainnet.rpcUrls.default.http,
};

export const VIEM_CHAINS: Record<number, Chain> = { 1: mainnet, 56: bsc, 8453: base, 42161: arbitrum, 10: optimism, 137: polygon, 43114: avalanche, 1990: qieMainnet };
