import type { Address } from "viem";

import { appChain, appRpcUrls, explorerUrl } from "@/lib/network";

/**
 * Pay a bill's own address from the wallet this page is open in (a phone wallet's own browser, or a desktop
 * extension), using the wallet's EIP-1193 provider directly: no sign-in, no WalletConnect.
 *
 * A QR can't add a network to a wallet. EIP-681's `@1990` only names the chain, and a wallet without QIE rejects it.
 * Only a page open in the wallet can ask: switch to QIE (EIP-3326), and on "unknown chain" add it (EIP-3085), which
 * the wallet shows as one approval. So the bill's QR opens this page, and this page does that before it sends.
 */

interface Eip1193 {
  request(args: { method: string; params?: unknown[] }): Promise<unknown>;
}

type WalletWindow = Window & { ethereum?: Eip1193 };

/** The wallet this page is open in, if any. */
export function injectedWallet(): Eip1193 | null {
  if (typeof window === "undefined") return null;
  return (window as WalletWindow).ethereum ?? null;
}

/** What a wallet's "Add network" form asks for, as EIP-3085 sends it. */
export const qieNetwork = {
  chainId: `0x${appChain.id.toString(16)}`,
  chainName: appChain.name,
  nativeCurrency: appChain.nativeCurrency,
  rpcUrls: [...appRpcUrls],
  blockExplorerUrls: [explorerUrl],
};

/** MetaMask Mobile nests the code under data.originalError (wagmi unwraps it the same way). */
function errorCode(error: unknown): number | undefined {
  const e = error as { code?: number; data?: { originalError?: { code?: number } } } | null;
  return e?.data?.originalError?.code ?? e?.code;
}

const REJECTED = 4001;

export class WalletError extends Error {}

function words(error: unknown, fallback: string): WalletError {
  if (errorCode(error) === REJECTED) return new WalletError("You cancelled it in your wallet. Nothing moved.");
  return new WalletError(fallback);
}

/** The wallet on QIE: switch to it, and add it first if the wallet has never seen it. */
async function onQie(wallet: Eip1193): Promise<void> {
  const current = await wallet.request({ method: "eth_chainId" }).catch(() => null);
  if (typeof current === "string" && Number.parseInt(current, 16) === appChain.id) return;
  try {
    await wallet.request({ method: "wallet_switchEthereumChain", params: [{ chainId: qieNetwork.chainId }] });
    return;
  } catch (error) {
    if (errorCode(error) === REJECTED) throw words(error, "");
    // 4902 is "unknown chain"; some wallets answer -32603 or their own code for it, so any other failure tries adding.
  }
  try {
    await wallet.request({ method: "wallet_addEthereumChain", params: [qieNetwork] });
  } catch (error) {
    throw words(error, "Your wallet didn’t add the QIE network. Add it yourself with the details below, then try again.");
  }
  // MetaMask switches once it adds; some wallets only add. Ask once more, and stop if it still isn't on QIE.
  await wallet.request({ method: "wallet_switchEthereumChain", params: [{ chainId: qieNetwork.chainId }] }).catch(() => undefined);
  const after = await wallet.request({ method: "eth_chainId" }).catch(() => null);
  if (typeof after === "string" && Number.parseInt(after, 16) !== appChain.id) {
    throw new WalletError("Switch your wallet to the QIE network, then try again.");
  }
}

/** Connect, get on QIE, and send `valueWei` to `to`. Returns the transaction hash. */
export async function payFromInjected(to: Address, valueWei: bigint): Promise<string> {
  const wallet = injectedWallet();
  if (!wallet) throw new WalletError("No wallet in this browser. Open this page in your wallet app.");
  let from: string | undefined;
  try {
    const accounts = (await wallet.request({ method: "eth_requestAccounts" })) as string[];
    from = accounts[0];
  } catch (error) {
    throw words(error, "Your wallet didn’t connect. Try again.");
  }
  if (!from) throw new WalletError("Your wallet didn’t share an address. Try again.");
  await onQie(wallet);
  try {
    return (await wallet.request({
      method: "eth_sendTransaction",
      params: [{ from, to, value: `0x${valueWei.toString(16)}` }],
    })) as string;
  } catch (error) {
    throw words(error, "Your wallet didn’t send it. Check you have enough QIE for the amount and the network fee.");
  }
}
