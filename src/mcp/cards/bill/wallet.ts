import UniversalProvider from "@walletconnect/universal-provider";
import { getAddress, type Hex, numberToHex } from "viem";

/**
 * The bill card's wallet: WalletConnect, with its pairing code drawn as the card's own QR (a wallet modal can't open
 * inside a chat app's sandbox). The person approves the payment in their own wallet app; nothing here holds a key.
 *
 * Most wallets don't know QIE yet. A WalletConnect request to a chain the session doesn't have fails before it reaches
 * the wallet, so QIE is asked for when connecting, and if the wallet leaves it out, the card asks the wallet to add it
 * through a chain the session does have (MetaMask grants an added chain to the connection), then waits for it.
 */

export type Connected = { address: Hex; name: string; icon: string | null };

export type WalletConfig = {
  origin: string;
  reownProjectId: string;
  /** The chain bills are paid on (QIE). */
  chain: { id: number; name: string; rpcUrls: string[]; explorerUrl: string };
  /** Every EVM chain to ask for, so one connection also serves the bridge card. */
  chains: number[];
};

const METHODS = ["eth_sendTransaction", "eth_signTypedData_v4", "personal_sign", "wallet_switchEthereumChain", "wallet_addEthereumChain"];
/** How long the wallet gets to approve adding QIE before the card asks the person to add it themselves. */
const ADD_CHAIN_WAIT_MS = 45_000;

let provider: UniversalProvider | null = null;
let starting: Promise<UniversalProvider> | null = null;
let onUri: ((uri: string) => void) | null = null;
let onGone: (() => void) | null = null;

async function ready(config: WalletConfig): Promise<UniversalProvider> {
  if (provider) return provider;
  starting ??= UniversalProvider.init({
    projectId: config.reownProjectId,
    metadata: {
      name: "Todoku",
      description: "Pay Nigerian bills with QIE",
      // Wallets check this against the page's real origin (WalletConnect Verify): inside a chat app that is the
      // app's sandbox, so naming it keeps the wallet from warning of a mismatch.
      url: location.origin,
      icons: [`${config.origin}/brand/todoku-192.png`],
    },
  }).then((p) => {
    p.on("display_uri", (uri: string) => onUri?.(uri));
    p.on("session_delete", () => onGone?.());
    provider = p;
    return p;
  });
  return starting;
}

/** The session's accounts, read fresh (a wallet that adds a chain grants it with a session update). */
function accounts(p: UniversalProvider): string[] {
  const topic = p.session?.topic;
  if (!topic) return [];
  try {
    return p.client.session.get(topic).namespaces.eip155?.accounts ?? [];
  } catch {
    return p.session?.namespaces.eip155?.accounts ?? [];
  }
}

function connectedFrom(p: UniversalProvider): Connected | null {
  const account = accounts(p)[0];
  if (!p.session || !account) return null;
  const peer = p.session.peer.metadata;
  return { address: getAddress(account.split(":")[2]), name: peer.name || "Your wallet", icon: peer.icons?.[0] ?? null };
}

/** A session this browser already has (this card or the bridge card, opened before in the same chat app). */
export async function restore(config: WalletConfig, gone: () => void): Promise<Connected | null> {
  if (!config.reownProjectId) return null;
  onGone = gone;
  const p = await ready(config).catch(() => null);
  return p ? connectedFrom(p) : null;
}

/** A new pairing code (handed to `uri` as soon as WalletConnect makes it), resolved once the wallet approves. */
export async function connect(config: WalletConfig, uri: (value: string) => void, gone: () => void): Promise<Connected> {
  if (!config.reownProjectId) throw new Error("Wallet connections aren’t set up on this server.");
  onUri = uri;
  onGone = gone;
  const p = await ready(config);
  if (p.session) await p.disconnect().catch(() => {});
  const ids = [config.chain.id, ...config.chains.filter((id) => id !== config.chain.id)];
  await p.connect({
    optionalNamespaces: {
      eip155: {
        chains: ids.map((id) => `eip155:${id}`),
        methods: METHODS,
        events: ["chainChanged", "accountsChanged"],
        rpcMap: { [config.chain.id]: config.chain.rpcUrls[0] },
      },
    },
  });
  const connected = connectedFrom(p);
  if (!connected) throw new Error("Your wallet didn’t share an EVM address.");
  return connected;
}

export async function disconnect(): Promise<void> {
  await provider?.disconnect().catch(() => {});
}

/** True once the wallet has QIE in this connection. */
function hasChain(p: UniversalProvider, chainId: number): boolean {
  return accounts(p).some((a) => a.startsWith(`eip155:${chainId}:`));
}

/**
 * QIE in this connection, adding it to the wallet first when it's missing. `adding` lets the card say "Approve adding
 * QIE in your wallet" while it waits.
 */
async function ensureChain(p: UniversalProvider, config: WalletConfig, adding: () => void): Promise<string> {
  const { chain } = config;
  const target = `eip155:${chain.id}`;
  if (hasChain(p, chain.id)) return target;
  const via = accounts(p)[0]?.split(":").slice(0, 2).join(":");
  if (!via) throw new Error("Your wallet didn’t share an EVM address.");
  adding();
  await p.request(
    {
      method: "wallet_addEthereumChain",
      params: [{ chainId: numberToHex(chain.id), chainName: chain.name, nativeCurrency: { name: "QIE", symbol: "QIE", decimals: 18 }, rpcUrls: chain.rpcUrls, blockExplorerUrls: [chain.explorerUrl] }],
    },
    via,
  );
  const deadline = Date.now() + ADD_CHAIN_WAIT_MS;
  while (!hasChain(p, chain.id) && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 500));
  if (!hasChain(p, chain.id)) throw new Error(`Your wallet added ${chain.name} but didn’t share it with Todoku. Disconnect, connect again, and allow ${chain.name}.`);
  return target;
}

/**
 * QIE ready in the wallet, before the bill is priced: a price holds about a minute, and adding a network can take the
 * person longer than that.
 */
export async function prepare(config: WalletConfig, adding: () => void): Promise<void> {
  await ensureChain(await ready(config), config, adding);
}

/** One transaction on QIE, from the connected address. Resolves with its hash once the wallet sends it. */
export async function sendTransaction(config: WalletConfig, from: Hex, tx: { to: string; data: string; value: string }): Promise<Hex> {
  const p = await ready(config);
  const chain = await ensureChain(p, config, () => {});
  try {
    await p.request({ method: "wallet_switchEthereumChain", params: [{ chainId: numberToHex(config.chain.id) }] }, chain);
  } catch {
    // Wallets that sign on any chain don't need it; the transaction request names its chain anyway.
  }
  p.setDefaultChain(chain);
  return p.request<Hex>({ method: "eth_sendTransaction", params: [{ from, to: tx.to, data: tx.data, value: numberToHex(BigInt(tx.value || "0")) }] }, chain);
}

/** "You declined" for a wallet's no, and a short reason for anything else. */
export function walletError(error: unknown): string {
  const e = error as { code?: number; message?: string; shortMessage?: string; cause?: { code?: number } } | null;
  const text = `${e?.shortMessage ?? ""} ${e?.message ?? ""}`;
  if (e?.code === 4001 || e?.code === 5000 || e?.cause?.code === 4001 || /reject|denied|declin|cancel/i.test(text)) return "You declined in your wallet. Nothing was sent.";
  if (/insufficient funds/i.test(text)) return "Not enough QIE in this wallet for the bill and its gas.";
  return (e?.shortMessage ?? e?.message ?? "Your wallet couldn’t do that.").split("\n")[0].slice(0, 180);
}
