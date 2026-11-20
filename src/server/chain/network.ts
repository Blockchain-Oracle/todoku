import { type Address, type Chain, getAddress } from "viem";

import { QIE_CONTRACTS, QIE_NETWORKS, type QieNetwork, chainFor } from "@/config/chain";
import { serverEnv } from "@/config/env";

/** The QIE network this process runs on (QIE_NETWORK), and the addresses that depend on it. */

export function activeNetwork(): QieNetwork {
  return serverEnv().QIE_NETWORK;
}

export function activeChain(): Chain {
  return chainFor(activeNetwork());
}

export function activeChainId(): number {
  return QIE_NETWORKS[activeNetwork()].id;
}

export function activeRpcUrls(): readonly string[] {
  const override = serverEnv().QIE_RPC_URL;
  return override ? [override] : QIE_NETWORKS[activeNetwork()].rpcUrls;
}

/** The settlement token: QUSDC on mainnet, Todoku's test QUSDC on testnet. */
export function settlementToken(): Address {
  if (activeNetwork() === "mainnet") return getAddress(QIE_CONTRACTS.qusdc);
  const address = serverEnv().QUSDC_ADDRESS;
  if (!address) throw new Error("QUSDC_ADDRESS is required on testnet");
  return getAddress(address);
}

/** The swap router: QIEDEX on mainnet, Todoku's test router on testnet. */
export function swapRouter(): Address {
  if (activeNetwork() === "mainnet") return getAddress(QIE_CONTRACTS.qiedexRouter);
  const address = serverEnv().ROUTER_ADDRESS;
  if (!address) throw new Error("ROUTER_ADDRESS is required on testnet");
  return getAddress(address);
}
