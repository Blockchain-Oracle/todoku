import TonConnect, { type Wallet } from "@tonconnect/sdk";

/**
 * The card's TON wallet: TON Connect without its UI kit (a wallet modal can't open inside a chat app's sandbox).
 * The connection link is drawn as the card's own QR: the phone wallet scans it, the person approves, and later
 * approves the transfer Relay built for that wallet. Nothing here holds a key. Loaded only when a TON source is picked.
 */

export type TonApp = "tonkeeper" | "telegram" | "any";
export type TonAccount = { raw: string; name: string };
export type TonMessage = { to: string; value: string; body?: string };

/** Wallet-specific links a phone camera opens straight in that app (from TON Connect's wallets list, 2026-11-29). */
const APPS = {
  tonkeeper: { universalLink: "https://app.tonkeeper.com/ton-connect", bridgeUrl: "https://bridge.tonapi.io/bridge" },
  telegram: { universalLink: "https://t.me/wallet?attach=wallet", bridgeUrl: "https://walletbot.me/tonconnect-bridge/bridge" },
} as const;
/** Every common wallet's bridge: the tc:// link they make is read by any TON wallet's own scanner. */
const ANY = ["https://bridge.tonapi.io/bridge", "https://walletbot.me/tonconnect-bridge/bridge", "https://tonconnectbridge.mytonwallet.org/bridge/", "https://connect.tonhubapi.com/tonconnect"];
/** How long the wallet has to approve the transfer. */
const VALID_SECONDS = 5 * 60;

let connector: TonConnect | null = null;
let waiting: ((account: TonAccount) => void) | null = null;
let onGone: (() => void) | null = null;

const accountOf = (wallet: Wallet): TonAccount => ({ raw: wallet.account.address, name: wallet.device.appName || "TON wallet" });

function get(origin: string): TonConnect {
  if (connector) return connector;
  // The wallet fetches the manifest itself; it names Todoku Bridge's site, not the chat app's sandbox.
  // No analytics from inside someone's chat (its collector isn't in the card's network list anyway).
  connector = new TonConnect({ manifestUrl: `${origin}/tonconnect-manifest.json`, analytics: { mode: "off" } });
  connector.onStatusChange(
    (wallet) => {
      if (wallet) waiting?.(accountOf(wallet));
      else onGone?.();
    },
    () => {},
  );
  return connector;
}

/** A TON wallet this sandbox connected before comes back without a new code. */
export async function restore(origin: string, gone: () => void): Promise<TonAccount | null> {
  const c = get(origin);
  onGone = gone;
  await c.restoreConnection().catch(() => {});
  return c.wallet ? accountOf(c.wallet) : null;
}

/** A new connection link for `app` (handed to `link` at once), resolved once the wallet approves. */
export async function connect(origin: string, app: TonApp, link: (value: string) => void, gone: () => void): Promise<TonAccount> {
  const c = get(origin);
  onGone = gone;
  if (c.connected && c.wallet) return accountOf(c.wallet);
  const approved = new Promise<TonAccount>((resolve) => (waiting = resolve));
  const url = app === "any" ? c.connect(ANY.map((bridgeUrl) => ({ bridgeUrl }))) : c.connect({ ...APPS[app] });
  link(url);
  return approved;
}

export async function disconnect(): Promise<void> {
  await connector?.disconnect().catch(() => {});
}

/** Relay's TON messages, approved in the wallet. Resolves once the wallet has sent them. */
export async function send(messages: TonMessage[]): Promise<string> {
  if (!connector?.connected) throw new Error("Connect your TON wallet again.");
  const result = await connector.sendTransaction({
    validUntil: Math.floor(Date.now() / 1000) + VALID_SECONDS,
    messages: messages.map((m) => ({ address: m.to, amount: m.value, ...(m.body ? { payload: m.body } : {}) })),
  });
  return result.boc;
}
