import { arbitrum, avalanche, base, bsc, defineChain, mainnet, optimism, polygon } from "@reown/appkit/networks";
import { WagmiAdapter } from "@reown/appkit-adapter-wagmi";
import { fallback, http } from "wagmi";

import { clientEnv } from "@/config/env";
import { RPC_URLS } from "@/config/evm";
import { QIE_CHAIN_ID, QIE_EXPLORER_URL, QIE_NATIVE_CURRENCY, QIE_RPC_URLS } from "@/config/qie";

/**
 * One EVM connection for every EVM chain (Abu: "just one MetaMask connection"). AppKit's wagmi adapter with our own
 * RPCs as transports (Reown's RPC becomes a second fallback on the chains it serves, and never serves QIE:
 * context/bridge/08 §2.2). QIE is a custom network; its first RPC is the one wallets get when the chain is added.
 */

export const qie = defineChain({
  id: QIE_CHAIN_ID,
  caipNetworkId: `eip155:${QIE_CHAIN_ID}`,
  chainNamespace: "eip155",
  name: "QIE",
  nativeCurrency: QIE_NATIVE_CURRENCY,
  rpcUrls: { default: { http: [...QIE_RPC_URLS] } },
  blockExplorers: { default: { name: "QIE Explorer", url: QIE_EXPLORER_URL } },
});

export const networks = [base, mainnet, bsc, arbitrum, optimism, polygon, avalanche, qie] as const;

const MORE_RPCS: Record<number, readonly string[]> = {
  8453: ["https://base-rpc.publicnode.com", "https://mainnet.base.org"],
  42161: ["https://arbitrum-one-rpc.publicnode.com", "https://arb1.arbitrum.io/rpc"],
  10: ["https://optimism-rpc.publicnode.com", "https://mainnet.optimism.io"],
  137: ["https://polygon-bor-rpc.publicnode.com"],
  43114: ["https://avalanche-c-chain-rpc.publicnode.com", "https://api.avax.network/ext/bc/C/rpc"],
};

export function rpcUrls(chainId: number): readonly string[] {
  return RPC_URLS[chainId] ?? MORE_RPCS[chainId] ?? [];
}

export const projectId = clientEnv.NEXT_PUBLIC_REOWN_PROJECT_ID ?? "";

export const wagmiAdapter = new WagmiAdapter({
  ssr: true,
  projectId,
  networks: [...networks],
  transports: Object.fromEntries(networks.map((n) => [n.id, fallback(rpcUrls(Number(n.id)).map((url) => http(url, { batch: true })))])),
});

export const wagmiConfig = wagmiAdapter.wagmiConfig;
