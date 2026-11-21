import { type Address, getAddress } from "viem";

import { QIE_CONTRACTS, QIE_NETWORKS, chainFor } from "@/config/chain";
import { clientEnv } from "@/config/env";

/** The QIE network the browser talks to, and the addresses that depend on it (client side). */

export const appNetwork = clientEnv.NEXT_PUBLIC_QIE_NETWORK;
export const appChain = chainFor(appNetwork);
export const isTestnet = appNetwork === "testnet";

export const appRpcUrls: readonly string[] = clientEnv.NEXT_PUBLIC_QIE_RPC_URL
  ? [clientEnv.NEXT_PUBLIC_QIE_RPC_URL]
  : QIE_NETWORKS[appNetwork].rpcUrls;

/** QUSDC on mainnet; Todoku's test QUSDC on testnet (null until it is deployed there). */
export const qusdcAddress: Address | null =
  appNetwork === "mainnet"
    ? getAddress(QIE_CONTRACTS.qusdc)
    : clientEnv.NEXT_PUBLIC_QUSDC_ADDRESS
      ? getAddress(clientEnv.NEXT_PUBLIC_QUSDC_ADDRESS)
      : null;

export const qusdcSymbol = isTestnet ? "tQUSDC" : "QUSDC";
export const qieSymbol = isTestnet ? "test QIE" : "QIE";

export const escrowAddress: Address | null = clientEnv.NEXT_PUBLIC_ESCROW_ADDRESS
  ? getAddress(clientEnv.NEXT_PUBLIC_ESCROW_ADDRESS)
  : null;

export const explorerUrl = QIE_NETWORKS[appNetwork].explorerUrl;
