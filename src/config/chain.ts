import { defineChain } from "viem";

/**
 * QIE mainnet (EVM chain 1990) facts and the QIE contracts and APIs Todoku integrates with.
 * Every value is from context/build/qie-integration.md (read live on 2026-11-20).
 */

export const QIE_CHAIN_ID = 1990 as const;
export const QIE_CHAIN_ID_HEX = "0x7c6" as const;

export const QIE_RPC_URLS = [
  "https://rpc5mainnet.qie.digital",
  "https://rpc1mainnet.qie.digital",
  "https://rpc2mainnet.qie.digital",
  "https://rpc3mainnet.qie.digital",
  "https://rpc4mainnet.qie.digital",
] as const;

export const QIE_EXPLORER_URL = "https://mainnet.qie.digital" as const;
export const QIE_EXPLORER_API_URL = "https://mainnet.qie.digital/api" as const;

export const QIE_NATIVE_CURRENCY = { name: "QIE", symbol: "QIE", decimals: 18 } as const;

/** Contracts on QIE mainnet. */
export const QIE_CONTRACTS = {
  /** QIEDEX router (Uniswap V2 Router02 clone). Refunds leftover native QIE to msg.sender. */
  qiedexRouter: "0x08cd2e72e156D8563B4351eb4065C262A9f553Ef",
  qiedexFactory: "0x8E23128a5511223bE6c0d64106e2D4508C08398C",
  /** Wrapped QIE (router.WETH()), 18 decimals. */
  wqie: "0x0087904D95BEe9E5F24dc8852804b547981A9139",
  /** QIE stablecoin, 6 decimals, no permit. */
  qusdc: "0x3F43DA82eC9A4f5285F10FaF1F26EcA7319E5DA5",
  /** WQIE/QUSDC pair: token0 = WQIE, token1 = QUSDC. */
  wqieQusdcPair: "0x73a3ccf7da7e473ed2e9994ae764f0e30f4e4dfe",
  /** QUSDC → WUSDC (burnAndWithdraw), then the stablecoin bridge to USDC on Ethereum. */
  qusdVault: "0xdC20F1fee9e03184ddabcCe96F01E3c570E43D45",
  qieStablecoinBridge: "0x774C7f8Dca344fd1c25aFfC4b968d4A52365F5aE",
  /** QIELend (Compound V2 fork). */
  qieLendComptroller: "0x69a31E3D361C69B37463aa67Ef93067dC760fBD4",
  qieLendQWqie: "0x25A9bD97C90161A622a75A4Fd87ea0e7507324CA",
  qieLendQQusdc: "0x3EcD3b3fa22Cc251301BA78F4Ba014f78B6FE542",
  /** QIE Oracle QIE/USDT AggregatorV3 feed (single owner; can be hours stale). */
  qieUsdtFeed: "0x3Bc617cF3A4Bb77003e4c556B87b13D556903D17",
  /** QIE ID contracts. */
  qieIdZone: "0x9aab56e7727af53A3131985BFB16d845319b7bdc",
  qieIdReverseResolver: "0x76ec8ed377cC0d36D1B48027ac7892Ec6799171E",
  qieIdMetadata: "0xCFBcBCA93c607590b211c81C7DBcdbd7eD6CC6ED",
  qieIdPaymentMetadata: "0x8777d01d509D0eA71FB38F88F79867da558d5018",
} as const satisfies Record<string, `0x${string}`>;

export const QIE_APIS = {
  /** QIEDEX Swap API: public, keyless, returns quotes and unsigned transactions only. */
  qiedex: "https://api.dex.qie.digital",
  /** QIELend API: markets, health. */
  qieLend: "https://api.qielend.qie.digital",
  /** QIE ID keyless public API: lookup, resolution, verified (30 requests per minute per IP). */
  qieId: "https://sdk-live.qie.digital",
} as const;

/** QIE Wallet announces itself through EIP-6963 with this reverse-DNS id. */
export const QIE_WALLET_RDNS = "me.qiewallet" as const;

export function explorerTxUrl(hash: string): string {
  return `${QIE_EXPLORER_URL}/tx/${hash}`;
}

export function explorerAddressUrl(address: string): string {
  return `${QIE_EXPLORER_URL}/address/${address}`;
}


/** QIE mainnet for viem/wagmi (chain 1990 is not in viem's built-in list). */
export const qieMainnet = defineChain({
  id: QIE_CHAIN_ID,
  name: "QIE Mainnet",
  nativeCurrency: QIE_NATIVE_CURRENCY,
  rpcUrls: {
    default: { http: [...QIE_RPC_URLS] },
  },
  blockExplorers: {
    default: { name: "QIE Explorer", url: QIE_EXPLORER_URL, apiUrl: QIE_EXPLORER_API_URL },
  },
});
