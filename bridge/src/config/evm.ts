import { type Chain } from "viem";
import { bsc, mainnet } from "viem/chains";

import { qieMainnet } from "./qie";

/**
 * Public RPCs per EVM chain, best first (context/bridge/07-stack-and-infra.md §5: publicnode and the official
 * endpoints answered batch + CORS on 2026-11-29; llamarpc, Ankr and polygon-rpc failed and are left out).
 */
export const RPC_URLS: Record<number, readonly string[]> = {
  1: ["https://ethereum-rpc.publicnode.com", "https://eth.drpc.org"],
  56: ["https://bsc-rpc.publicnode.com", "https://bsc-dataseed.bnbchain.org"],
  1990: qieMainnet.rpcUrls.default.http,
};

export const LANE_CHAINS: readonly Chain[] = [bsc, mainnet, qieMainnet];
