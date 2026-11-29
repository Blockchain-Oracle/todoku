import { parseAbi } from "viem";

/**
 * QIE's own bridge, lane by lane (context/bridge/01-qie-official-bridge.md §3, verified sources in
 * .firecrawl/bridge/qie-bridge/explorer/). Every deposit pays its own caller, at the same address on the other
 * chain: there is no recipient parameter (§4). So the user's own wallet always signs the lane step.
 */

/** v1 QIEBridge (the BNB Chain lane, both sides). */
export const qieBridgeV1Abi = parseAbi([
  "function burn(uint256 amount)",
  "function lock() payable",
  "function paused() view returns (bool)",
  "function feeBasisPoints() view returns (uint256)",
  "function wrappedToken() view returns (address)",
  "event Burned(address indexed from, uint256 amount, uint256 bridgeId)",
  "event Released(address indexed to, uint256 amount, uint256 bridgeId)",
  "event Locked(address indexed from, uint256 amount, uint256 bridgeId)",
  "event Minted(address indexed to, uint256 amount, uint256 bridgeId)",
]);

export const BSC_CHAIN_ID = 56 as const;
export const ETHEREUM_CHAIN_ID = 1 as const;

/** The BNB Chain lane: 0 fee, no on-chain cap, median 17 s into QIE (n=105). */
export const BSC_LANE = {
  id: "bsc",
  /** On BNB Chain: burn(amount) turns WQIE into native QIE on QIE, no approve (the bridge owns WQIE). */
  bscBridge: "0x5A9808d92a3EC9Cc20CF3f11243Ba64ADCd281Bc",
  /** WQIE on BNB Chain, 18 decimals (official on BNB Chain only). */
  bscWqie: "0x775AcF0Fae2B97789eA58e775789925ADE06b867",
  /** On QIE: pays native QIE with release(to, amount), and takes lock() for the way out. */
  qieBridge: "0x1e41a39caAa51F8644B487D9ef4AFECD4cE2e897",
  /** QIE's backend for this lane (status by lowercase source tx; CORS open). */
  api: "https://bsc.qie-bb.qie.digital/api",
  medianSeconds: 17,
  p90Seconds: 54,
} as const;

/** The Ethereum lane: 0.1%, 10,000 QIE per tx and per day per direction for everyone, median 162 s. */
export const ETH_LANE = {
  id: "eth",
  /** BridgeVault, the same address on Ethereum and QIE. */
  vault: "0x81281e05F7Ad0e699CcF26b0aA7A1D17EF421CA7",
  /** WQIE on Ethereum (official; 0x775A… on Ethereum is an old contract QIE disowns). */
  ethWqie: "0xAC8d365ECc9074a679f75B3E6b2bbF303e466728",
  api: "https://eth.qie-bb.qie.digital/api",
  feeBps: 10,
  medianSeconds: 162,
} as const;
