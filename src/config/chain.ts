import { type Chain, defineChain } from "viem";

/**
 * QIE networks and the QIE contracts and APIs Todoku integrates with.
 * Mainnet values read live from the chain on 2026-11-20. Testnet values:
 * network-config.md and live probes on 2026-11-20 (rpc4 and rpc5 answered; rpc1, rpc2 and rpc6 timed out).
 *
 * Development and staging run on testnet (chain 1983); production and the submission run on mainnet (chain 1990).
 * QIEDEX and QUSDC are not deployed on testnet, so testnet uses Todoku's own stand-ins (contracts/src/testnet),
 * whose addresses come from the environment.
 */

export type QieNetwork = "mainnet" | "testnet";

export const QIE_NATIVE_CURRENCY = { name: "QIE", symbol: "QIE", decimals: 18 } as const;

interface NetworkInfo {
  id: number;
  idHex: `0x${string}`;
  name: string;
  rpcUrls: readonly string[];
  explorerUrl: string;
  explorerApiUrl: string;
}

export const QIE_NETWORKS: Record<QieNetwork, NetworkInfo> = {
  mainnet: {
    id: 1990,
    idHex: "0x7c6",
    name: "QIE Mainnet",
    rpcUrls: [
      "https://rpc5mainnet.qie.digital",
      "https://rpc1mainnet.qie.digital",
      "https://rpc2mainnet.qie.digital",
      "https://rpc3mainnet.qie.digital",
      "https://rpc4mainnet.qie.digital",
    ],
    explorerUrl: "https://mainnet.qie.digital",
    explorerApiUrl: "https://mainnet.qie.digital/api",
  },
  testnet: {
    id: 1983,
    idHex: "0x7bf",
    name: "QIE Testnet",
    rpcUrls: [
      "https://rpc4testnet.qie.digital",
      "https://rpc5testnet.qie.digital",
      "https://rpc1testnet.qie.digital",
      "https://rpc2testnet.qie.digital",
      "https://rpc6testnet.qie.digital",
    ],
    explorerUrl: "https://testnet.qie.digital",
    explorerApiUrl: "https://testnet.qie.digital/api",
  },
};

export function parseNetwork(value: string | undefined): QieNetwork {
  return value === "testnet" ? "testnet" : "mainnet";
}

function toChain(info: NetworkInfo): Chain {
  return defineChain({
    id: info.id,
    name: info.name,
    nativeCurrency: QIE_NATIVE_CURRENCY,
    rpcUrls: { default: { http: [...info.rpcUrls] } },
    blockExplorers: { default: { name: "QIE Explorer", url: info.explorerUrl, apiUrl: info.explorerApiUrl } },
    testnet: info.id === 1983,
  });
}

/** viem/wagmi chain definitions (neither chain is in viem's built-in list). */
export const qieMainnet = toChain(QIE_NETWORKS.mainnet);
export const qieTestnet = toChain(QIE_NETWORKS.testnet);

export function chainFor(network: QieNetwork): Chain {
  return network === "testnet" ? qieTestnet : qieMainnet;
}

/** Contracts on QIE mainnet. */
export const QIE_CONTRACTS = {
  /** QIEDEX router (Uniswap V2 Router02 clone). Refunds leftover native QIE to msg.sender. */
  qiedexRouter: "0x08cd2e72e156D8563B4351eb4065C262A9f553Ef",
  qiedexFactory: "0x8E23128a5511223bE6c0d64106e2D4508C08398C",
  /** Wrapped QIE (router.WETH()), 18 decimals. */
  wqie: "0x0087904D95BEe9E5F24dc8852804b547981A9139",
  /** QIE stablecoin, 6 decimals, no permit. */
  qusdc: "0x3F43DA82eC9A4f5285F10FaF1F26EcA7319E5DA5",
  /** What QIE's bridge mints on QIE for other chains' coins (they can't pay gas on QIE). */
  wbnb: "0x9e02ba5dE6d26D5Ca5688Ed3999C6bcF4F3e966E",
  wethBridged: "0xAC8d365ECc9074a679f75B3E6b2bbF303e466728",
  wusdcEth: "0x0e93FAcc0a2cfD418403f3AD3EEfB5C8b2dfAec7",
  wusdtEth: "0xCB7bBC584475dce754a918ccD92FF6E0211f3CEE",
  /** QIE Oracle feeds (AggregatorV3, 8 decimals) used to value bridged BNB and ETH. */
  bnbUsdtFeed: "0x775A56117Fdb8b31877E75Ceeb68C96765b031e6",
  ethUsdtFeed: "0x4bb7012Fbc79fE4Ae9B664228977b442b385500d",
  /** WQIE/QUSDC pair: token0 = WQIE, token1 = QUSDC. */
  wqieQusdcPair: "0x73a3ccf7da7e473ed2e9994ae764f0e30f4e4dfe",
  /** QUSDC → WUSDC (burnAndWithdraw), then the stablecoin bridge to USDC on Ethereum. */
  qusdVault: "0xdC20F1fee9e03184ddabcCe96F01E3c570E43D45",
  qieStablecoinBridge: "0x774C7f8Dca344fd1c25aFfC4b968d4A52365F5aE",
  /** QIELend (Compound V2 fork). */
  qieLendComptroller: "0x69a31E3D361C69B37463aa67Ef93067dC760fBD4",
  qieLendQWqie: "0x25A9bD97C90161A622a75A4Fd87ea0e7507324CA",
  qieLendQQusdc: "0x3EcD3b3fa22Cc251301BA78F4Ba014f78B6FE542",
  /** QIELend's price oracle (comptroller.oracle()); reads the QIE/USDT feed below. */
  qieLendOracle: "0x02D1D90247C030Cb69c6Db90e0d891d710c215E0",
  /** QIE Oracle QIE/USDT AggregatorV3 feed (single owner; can be hours stale). */
  qieUsdtFeed: "0x3Bc617cF3A4Bb77003e4c556B87b13D556903D17",
  /** QIE ID contracts. */
  qieIdZone: "0x9aab56e7727af53A3131985BFB16d845319b7bdc",
  qieIdReverseResolver: "0x76ec8ed377cC0d36D1B48027ac7892Ec6799171E",
  qieIdMetadata: "0xCFBcBCA93c607590b211c81C7DBcdbd7eD6CC6ED",
  qieIdPaymentMetadata: "0x8777d01d509D0eA71FB38F88F79867da558d5018",
} as const satisfies Record<string, `0x${string}`>;

export const QIE_APIS = {
  /** QIEDEX Swap API (mainnet): public, keyless. Also prices testnet, so test amounts look like real ones. */
  qiedex: "https://api.dex.qie.digital",
  /** QIELend API: markets, health. */
  qieLend: "https://api.qielend.qie.digital",
  /** QIE ID keyless public API: lookup, resolution, verified (30 requests per minute per IP). */
  qieId: "https://sdk-live.qie.digital",
  /** QIE ID app: claim a .qie name, buy a premium one, verify (KYC). */
  qieIdApp: "https://id.qie.digital",
} as const;

/** QIE Wallet announces itself through EIP-6963 with this reverse-DNS id. */
export const QIE_WALLET_RDNS = "me.qiewallet" as const;

export function explorerTxUrl(network: QieNetwork, hash: string): string {
  return `${QIE_NETWORKS[network].explorerUrl}/tx/${hash}`;
}

export function explorerAddressUrl(network: QieNetwork, address: string): string {
  return `${QIE_NETWORKS[network].explorerUrl}/address/${address}`;
}
