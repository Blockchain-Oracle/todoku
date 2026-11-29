import { type Chain, defineChain } from "viem";

/**
 * QIE mainnet (EVM chain 1990) and the QIE contracts the bridge touches.
 * Copied from Todoku's src/config/chain.ts (mainnet only: QIE's bridge has no testnet).
 * Addresses: context/bridge/01-qie-official-bridge.md and context/03-defi-and-payments/*.md (read live 2026-11-20…29).
 */

export const QIE_CHAIN_ID = 1990 as const;
export const QIE_NATIVE_CURRENCY = { name: "QIE", symbol: "QIE", decimals: 18 } as const;

/** rpc5 first: AppKit adds chain 1990 to wallets with the first URL only, so the steadiest one leads. */
export const QIE_RPC_URLS = [
  "https://rpc5mainnet.qie.digital",
  "https://rpc1mainnet.qie.digital",
  "https://rpc2mainnet.qie.digital",
  "https://rpc3mainnet.qie.digital",
  "https://rpc4mainnet.qie.digital",
] as const;

export const QIE_EXPLORER_URL = "https://mainnet.qie.digital";

export const qieMainnet: Chain = defineChain({
  id: QIE_CHAIN_ID,
  name: "QIE",
  nativeCurrency: QIE_NATIVE_CURRENCY,
  rpcUrls: { default: { http: [...QIE_RPC_URLS] } },
  blockExplorers: { default: { name: "QIE Explorer", url: QIE_EXPLORER_URL, apiUrl: `${QIE_EXPLORER_URL}/api` } },
  // QIE blocks land about every 3.6 s (context/01-qie-chain).
  blockTime: 3_600,
});

/** QIE-side tokens and contracts (all on chain 1990). */
export const QIE_CONTRACTS = {
  /** QIEDEX router (Uniswap V2 Router02 clone); router.WETH() is WQIE. */
  qiedexRouter: "0x08cd2e72e156D8563B4351eb4065C262A9f553Ef",
  /** Wrapped QIE on QIE (an ERC-20 there; can't pay gas). */
  wqie: "0x0087904D95BEe9E5F24dc8852804b547981A9139",
  /** QIE's dollar, 6 decimals, no permit. */
  qusdc: "0x3F43DA82eC9A4f5285F10FaF1F26EcA7319E5DA5",
  /** QUSDC ↔ WUSDC 1:1, and the QUSDC lane's bridge to Ethereum USDC. */
  qusdVault: "0xdC20F1fee9e03184ddabcCe96F01E3c570E43D45",
  qieStablecoinBridge: "0x774C7f8Dca344fd1c25aFfC4b968d4A52365F5aE",
  /** Wrapped assets the official bridge mints on QIE (the "BNB Coin" / "ETH Coin" trap); rescue sends them home. */
  wbnb: "0x9e02ba5dE6d26D5Ca5688Ed3999C6bcF4F3e966E",
  wethBridged: "0xAC8d365ECc9074a679f75B3E6b2bbF303e466728",
  wusdcEth: "0x0e93FAcc0a2cfD418403f3AD3EEfB5C8b2dfAec7",
  wusdtEth: "0xCB7bBC584475dce754a918ccD92FF6E0211f3CEE",
} as const satisfies Record<string, `0x${string}`>;

export const QIE_APIS = {
  qiedex: "https://api.dex.qie.digital",
  /** QIE ID keyless public API (30 requests per minute per IP). */
  qieId: "https://sdk-live.qie.digital",
} as const;

/** QIE Wallet announces itself through EIP-6963 with this id (it also reports isMetaMask). */
export const QIE_WALLET_RDNS = "me.qiewallet" as const;

export function qieTxUrl(hash: string): string {
  return `${QIE_EXPLORER_URL}/tx/${hash}`;
}

export function qieAddressUrl(address: string): string {
  return `${QIE_EXPLORER_URL}/address/${address}`;
}
