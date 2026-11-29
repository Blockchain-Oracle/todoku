import UniversalProvider from "@walletconnect/universal-provider";
import { getAddress, getTypesForEIP712Domain, type Hex, numberToHex, serializeTypedData, type TypedDataDomain } from "viem";

/**
 * The card's wallet: WalletConnect, with its pairing code drawn as the card's own QR (a wallet modal can't open
 * inside a chat app's sandbox). One session signs on every EVM chain the bridge uses; each request names its chain.
 * The person approves every transaction in their own wallet app. Nothing here holds a key.
 */

export type Connected = { address: Hex; name: string; icon: string | null };

type Config = { origin: string; reownProjectId: string; chains: { id: number; kind: string }[] };

const EVM_METHODS = ["eth_sendTransaction", "eth_signTypedData_v4", "personal_sign", "wallet_switchEthereumChain", "wallet_addEthereumChain"];

let provider: UniversalProvider | null = null;
let starting: Promise<UniversalProvider> | null = null;
let onUri: ((uri: string) => void) | null = null;
let onGone: (() => void) | null = null;

function evmChains(config: Config): string[] {
  return config.chains.filter((c) => c.kind === "evm").map((c) => `eip155:${c.id}`);
}

async function ready(config: Config): Promise<UniversalProvider> {
  if (provider) return provider;
  starting ??= UniversalProvider.init({
    projectId: config.reownProjectId,
    metadata: {
      name: "Todoku Bridge",
      description: "Any chain to QIE, gas included, and back out",
      // Wallets check this against the page's real origin (WalletConnect Verify): inside a chat app that is the
      // app's sandbox, so naming it keeps the wallet from warning of a mismatch.
      url: location.origin,
      icons: [`${config.origin}/icon.png`],
    },
  }).then((p) => {
    p.on("display_uri", (uri: string) => onUri?.(uri));
    p.on("session_delete", () => onGone?.());
    provider = p;
    return p;
  });
  return starting;
}

function connectedFrom(p: UniversalProvider): Connected | null {
  const session = p.session;
  const account = session?.namespaces.eip155?.accounts[0];
  if (!session || !account) return null;
  const address = getAddress(account.split(":")[2]);
  const peer = session.peer.metadata;
  return { address, name: peer.name || "Your wallet", icon: peer.icons?.[0] ?? null };
}

/**
 * The address the session signs with on one chain, or null when the wallet didn't approve that chain. A transfer
 * deposits on one chain and releases on another, so both must be the same address.
 */
export function accountOn(chainId: number): Hex | null {
  const accounts = provider?.session?.namespaces.eip155?.accounts ?? [];
  const found = accounts.find((a) => a.startsWith(`eip155:${chainId}:`));
  return found ? getAddress(found.split(":")[2]) : null;
}

/** A session this browser already has (a card opened again in the same chat app), without a new code. */
export async function restore(config: Config, gone: () => void): Promise<Connected | null> {
  if (!config.reownProjectId) return null;
  onGone = gone;
  const p = await ready(config).catch(() => null);
  return p ? connectedFrom(p) : null;
}

/** A new pairing code (handed to `uri` as soon as WalletConnect makes it), resolved once the wallet approves. */
export async function connect(config: Config, uri: (value: string) => void, gone: () => void): Promise<Connected> {
  if (!config.reownProjectId) throw new Error("Wallet connections aren’t set up on this server.");
  onUri = uri;
  onGone = gone;
  const p = await ready(config);
  if (p.session) await p.disconnect().catch(() => {});
  await p.connect({
    optionalNamespaces: {
      eip155: { chains: evmChains(config), methods: EVM_METHODS, events: ["chainChanged", "accountsChanged"] },
    },
  });
  const connected = connectedFrom(p);
  if (!connected) throw new Error("Your wallet didn’t share an EVM address.");
  return connected;
}

export async function disconnect(): Promise<void> {
  await provider?.disconnect().catch(() => {});
}

/** Point the wallet at a chain first (wallets that sign only on their current chain need it); a refusal is fine. */
async function onChain(p: UniversalProvider, chainId: number): Promise<string> {
  const chain = `eip155:${chainId}`;
  try {
    await p.request({ method: "wallet_switchEthereumChain", params: [{ chainId: numberToHex(chainId) }] }, chain);
  } catch {
    // The wallet signs per request anyway, or will say so when the transaction is asked.
  }
  p.setDefaultChain(chain);
  return chain;
}

export async function sendTransaction(config: Config, from: Hex, chainId: number, tx: { to: string; data: string; value: string; gas?: string }): Promise<Hex> {
  const p = await ready(config);
  const chain = await onChain(p, chainId);
  const params: Record<string, string> = { from, to: tx.to, data: tx.data, value: numberToHex(BigInt(tx.value || "0")) };
  if (tx.gas) params.gas = numberToHex(BigInt(tx.gas));
  return p.request<Hex>({ method: "eth_sendTransaction", params: [params] }, chain);
}

/** Relay's EIP-712 permit (numbers travel as strings; the encoder wants bigints for (u)int fields). */
export async function signTypedData(
  config: Config,
  from: Hex,
  chainId: number,
  sign: { domain: Record<string, unknown>; types: Record<string, { name: string; type: string }[]>; primaryType: string; value: Record<string, unknown> },
): Promise<Hex> {
  const p = await ready(config);
  const chain = await onChain(p, chainId);
  const types = Object.fromEntries(Object.entries(sign.types).filter(([name]) => name !== "EIP712Domain"));
  const message: Record<string, unknown> = { ...sign.value };
  for (const field of types[sign.primaryType] ?? []) {
    const v = message[field.name];
    if (/^u?int\d*$/.test(field.type) && (typeof v === "string" || typeof v === "number")) message[field.name] = BigInt(v);
  }
  const domain = { ...sign.domain, chainId: sign.domain.chainId === undefined ? undefined : Number(sign.domain.chainId) } as TypedDataDomain;
  // A permit for another chain is never signed here.
  if (domain.chainId !== undefined && domain.chainId !== chainId) throw new Error("That signature is for another chain. Nothing was signed.");
  // The domain's own type travels with the message: without it the domain serializes empty (wagmi adds it the same way).
  const typed = serializeTypedData({ domain, types: { EIP712Domain: getTypesForEIP712Domain({ domain }), ...types }, primaryType: sign.primaryType, message } as never);
  return p.request<Hex>({ method: "eth_signTypedData_v4", params: [from, typed] }, chain);
}

/** "You declined" for a wallet's no, and a short reason for anything else. */
export function walletError(error: unknown): string {
  const e = error as { code?: number; message?: string; shortMessage?: string; cause?: { code?: number } } | null;
  const text = `${e?.shortMessage ?? ""} ${e?.message ?? ""}`;
  if (e?.code === 4001 || e?.code === 5000 || e?.cause?.code === 4001 || /reject|denied|declin|cancel/i.test(text)) return "You declined in your wallet. Nothing was sent.";
  return (e?.shortMessage ?? e?.message ?? "Your wallet couldn’t do that.").split("\n")[0].slice(0, 180);
}
