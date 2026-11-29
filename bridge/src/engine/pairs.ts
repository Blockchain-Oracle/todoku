import { parseAbi } from "viem";

import { COPY } from "@/config/copy";
import { QIE_CHAIN_ID, QIE_CONTRACTS } from "@/config/qie";

import { BSC_CHAIN_ID, BSC_LANE, ETH_LANE, ETHEREUM_CHAIN_ID } from "./lanes";
import { isNative, NATIVE, QIE_FAMILY, type Token, tokenKey } from "./tokens";

/**
 * Every route QIE's own bridge offers, both ways (context/bridge/01-qie-official-bridge.md §3, rows 1–10), as data:
 * which contract the user's own wallet calls, on which chain, and what lands at the same address on the other side.
 * QIE's bridge has no recipient parameter (§4), so the user always signs the bridge step themselves.
 */

export const STABLE_BRIDGE = "0x06d6eBbe926b2E6822F4415a3692160D34daacc4" as const;
/** stable.qie.digital: USDC on Ethereum ↔ WUSDC on QIE, and the vault that turns WUSDC into QUSDC 1:1 (context/03 qusdc-stablecoin.md). */
export const QUSDC_ETH_BRIDGE = "0xA2c2CC61f1b6B7c16bEa554c435762Bc523eEB28" as const;
export const QUSDC_QIE_BRIDGE = "0x774C7f8Dca344fd1c25aFfC4b968d4A52365F5aE" as const;
export const WUSDC_QIE = "0xA6d5BadE588699aD37dc29110aca0852575e26cb" as const;
export const ETH_USDC = "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48" as const;
export const ETH_USDT = "0xdAC17F958D2ee523a2206206994597C13D831ec7" as const;

const LOGO = {
  qie: "/tokens/qie.webp",
  bnb: "https://assets.relay.link/icons/56/light.png",
  eth: "https://assets.relay.link/icons/1/light.png",
  usdc: "https://coin-images.coingecko.com/coins/images/6319/large/usdc.png?1696506694",
  usdt: "https://coin-images.coingecko.com/coins/images/39963/large/usdt.png?1724952731",
} as const;

/** The QIE side of the picker: what QIE's bridge delivers on QIE, and what it takes back out. */
export const QIE_SIDE: readonly Token[] = [
  { ...QIE_FAMILY[0] },
  { chainId: QIE_CHAIN_ID, address: QIE_CONTRACTS.wqie, symbol: "WQIE", name: "Wrapped QIE", decimals: 18, logo: LOGO.qie, official: true, wrapped: true },
  { ...QIE_FAMILY[1] },
  { chainId: QIE_CHAIN_ID, address: QIE_CONTRACTS.wbnb, symbol: "WBNB", name: "BNB bridged to QIE", decimals: 18, logo: LOGO.bnb, official: true },
  { chainId: QIE_CHAIN_ID, address: QIE_CONTRACTS.wethBridged, symbol: "WETH", name: "ETH bridged to QIE", decimals: 18, logo: LOGO.eth, official: true },
  { chainId: QIE_CHAIN_ID, address: QIE_CONTRACTS.wusdcEth, symbol: "wUSDC.eth", name: "USDC bridged to QIE", decimals: 6, logo: LOGO.usdc, official: true },
  { chainId: QIE_CHAIN_ID, address: QIE_CONTRACTS.wusdtEth, symbol: "wUSDT.eth", name: "USDT bridged to QIE", decimals: 6, logo: LOGO.usdt, official: true },
];

/** The token on the far side of each bridge step (what Relay brings in, or what the bridge pays out). */
export const FAR = {
  bscWqie: { chainId: BSC_CHAIN_ID, address: BSC_LANE.bscWqie, symbol: "WQIE", name: "Wrapped QIE", decimals: 18, logo: LOGO.qie, wrapped: true },
  ethWqie: { chainId: ETHEREUM_CHAIN_ID, address: ETH_LANE.ethWqie, symbol: "WQIE", name: "Wrapped QIE", decimals: 18, logo: LOGO.qie, wrapped: true },
  wusdc: { chainId: QIE_CHAIN_ID, address: WUSDC_QIE, symbol: "WUSDC", name: "USDC bridged to QIE (QUSDC's backing)", decimals: 6, logo: LOGO.usdc },
  bnb: { chainId: BSC_CHAIN_ID, address: NATIVE, symbol: "BNB", name: "BNB", decimals: 18, logo: LOGO.bnb },
  eth: { chainId: ETHEREUM_CHAIN_ID, address: NATIVE, symbol: "ETH", name: "Ether", decimals: 18, logo: LOGO.eth },
  usdc: { chainId: ETHEREUM_CHAIN_ID, address: ETH_USDC, symbol: "USDC", name: "USD Coin", decimals: 6, logo: LOGO.usdc },
  usdt: { chainId: ETHEREUM_CHAIN_ID, address: ETH_USDT, symbol: "USDT", name: "Tether USD", decimals: 6, logo: LOGO.usdt },
} as const satisfies Record<string, Token>;

export const qusdcBridgeAbi = parseAbi([
  "function lock(uint256 amount)",
  "function burn(uint256 amount, uint256 nonce)",
  "function userNonces(address user) view returns (uint256)",
]);
export const qusdVaultAbi = parseAbi(["function depositAndMint(uint256 amount)", "function burnAndWithdraw(uint256 amount)"]);

export const stableBridgeAbi = parseAbi([
  "function lock(address token, uint256 amount)",
  "function burn(address wrappedToken, uint256 amount, uint256 nonce)",
  "function userNonces(address user) view returns (uint256)",
]);

/** One step on QIE's own bridge, signed by the user, paid to the same address on the other chain. */
export type BridgeActionId =
  | "bsc-lock-bnb" // BNB on BNB Chain → WBNB on QIE (row 2)
  | "eth-lock-eth" // ETH on Ethereum → WETH on QIE (row 6)
  | "eth-lock-stable" // USDC/USDT on Ethereum → wUSDC.eth/wUSDT.eth on QIE (row 9)
  | "qie-lock-bsc" // QIE on QIE → WQIE on BNB Chain (row 3)
  | "qie-burn-wbnb" // WBNB on QIE → BNB on BNB Chain (row 4)
  | "qie-burn-weth" // WETH on QIE → ETH on Ethereum (row 8)
  | "qie-burn-stable" // wUSDC.eth/wUSDT.eth on QIE → USDC/USDT on Ethereum (row 10)
  | "eth-lock-wusdc" // USDC on Ethereum → WUSDC on QIE, stable.qie.digital (row 11)
  | "qie-burn-wusdc" // WUSDC on QIE → USDC on Ethereum, stable.qie.digital (row 12)
  | "qie-lock-eth" // QIE on QIE → WQIE on Ethereum, the Ethereum lane (row 7)
  | "bsc-burn-wqie" // WQIE already on BNB Chain → QIE (the lane's release, no Relay round trip)
  | "eth-burn-wqie"; // WQIE already on Ethereum → QIE

export interface BridgeAction {
  id: BridgeActionId;
  /** Where the user signs. */
  chainId: number;
  /** The contract the user calls. */
  contract: `0x${string}`;
  /** The bridge's contract on the far chain (what it pays out from, for a burn on QIE). */
  farContract: `0x${string}`;
  /** What the user hands in, and what lands on the other chain. */
  give: Token;
  get: Token;
  feeBps: number;
  /** Measured median, source tx → destination tx (01 §3). */
  medianSeconds: number;
  /** An ERC-20 approve comes first (the stable route only). */
  approve: boolean;
  /** Gas units of the user's call, for the gas check. */
  gas: bigint;
}

const qieToken = (address: string) => QIE_SIDE.find((t) => t.address.toLowerCase() === address.toLowerCase())!;

export function bridgeAction(id: BridgeActionId, stable?: "usdc" | "usdt"): BridgeAction {
  const wStable = stable === "usdt" ? qieToken(QIE_CONTRACTS.wusdtEth) : qieToken(QIE_CONTRACTS.wusdcEth);
  const ethStable = stable === "usdt" ? FAR.usdt : FAR.usdc;
  switch (id) {
    case "bsc-lock-bnb":
      return { id, chainId: BSC_CHAIN_ID, contract: BSC_LANE.bscBridge, farContract: BSC_LANE.qieBridge, give: FAR.bnb, get: qieToken(QIE_CONTRACTS.wbnb), feeBps: 0, medianSeconds: 17, approve: false, gas: 80_000n };
    case "eth-lock-eth":
      return { id, chainId: ETHEREUM_CHAIN_ID, contract: ETH_LANE.vault, farContract: ETH_LANE.vault, give: FAR.eth, get: qieToken(QIE_CONTRACTS.wethBridged), feeBps: ETH_LANE.feeBps, medianSeconds: 164, approve: false, gas: 90_000n };
    case "eth-lock-stable":
      return { id, chainId: ETHEREUM_CHAIN_ID, contract: STABLE_BRIDGE, farContract: STABLE_BRIDGE, give: ethStable, get: wStable, feeBps: 0, medianSeconds: 206, approve: true, gas: 160_000n };
    case "qie-lock-bsc":
      return { id, chainId: QIE_CHAIN_ID, contract: BSC_LANE.qieBridge, farContract: BSC_LANE.bscBridge, give: QIE_SIDE[0], get: FAR.bscWqie, feeBps: 0, medianSeconds: 19, approve: false, gas: 90_000n };
    case "qie-burn-wbnb":
      return { id, chainId: QIE_CHAIN_ID, contract: BSC_LANE.qieBridge, farContract: BSC_LANE.bscBridge, give: qieToken(QIE_CONTRACTS.wbnb), get: FAR.bnb, feeBps: 0, medianSeconds: 19, approve: false, gas: 90_000n };
    case "qie-burn-weth":
      return { id, chainId: QIE_CHAIN_ID, contract: ETH_LANE.vault, farContract: ETH_LANE.vault, give: qieToken(QIE_CONTRACTS.wethBridged), get: FAR.eth, feeBps: ETH_LANE.feeBps, medianSeconds: 120, approve: false, gas: 90_000n };
    case "qie-burn-stable":
      return { id, chainId: QIE_CHAIN_ID, contract: STABLE_BRIDGE, farContract: STABLE_BRIDGE, give: wStable, get: ethStable, feeBps: 0, medianSeconds: 156, approve: false, gas: 120_000n };
    case "eth-lock-wusdc":
      return { id, chainId: ETHEREUM_CHAIN_ID, contract: QUSDC_ETH_BRIDGE, farContract: QUSDC_QIE_BRIDGE, give: FAR.usdc, get: FAR.wusdc, feeBps: 0, medianSeconds: 314, approve: true, gas: 160_000n };
    case "qie-burn-wusdc":
      return { id, chainId: QIE_CHAIN_ID, contract: QUSDC_QIE_BRIDGE, farContract: QUSDC_ETH_BRIDGE, give: FAR.wusdc, get: FAR.usdc, feeBps: 0, medianSeconds: 147, approve: false, gas: 120_000n };
    case "qie-lock-eth":
      return { id, chainId: QIE_CHAIN_ID, contract: ETH_LANE.vault, farContract: ETH_LANE.vault, give: QIE_SIDE[0], get: FAR.ethWqie, feeBps: ETH_LANE.feeBps, medianSeconds: 102, approve: false, gas: 90_000n };
    case "bsc-burn-wqie":
      return { id, chainId: BSC_CHAIN_ID, contract: BSC_LANE.bscBridge, farContract: BSC_LANE.qieBridge, give: FAR.bscWqie, get: QIE_SIDE[0], feeBps: 0, medianSeconds: BSC_LANE.medianSeconds, approve: false, gas: 52_000n };
    case "eth-burn-wqie":
      return { id, chainId: ETHEREUM_CHAIN_ID, contract: ETH_LANE.vault, farContract: ETH_LANE.vault, give: FAR.ethWqie, get: QIE_SIDE[0], feeBps: ETH_LANE.feeBps, medianSeconds: ETH_LANE.medianSeconds, approve: false, gas: 65_000n };
  }
}

/** A leg of a route, in order. The runner executes them and the tracker draws them. */
export type PlanLeg =
  | {
      kind: "relay";
      from: Token;
      to: Token;
      /** quoted again when it runs (it follows a bridge step) */ later: boolean;
      /** The route's last leg, sent to someone else: Relay pays them directly. */
      toRecipient?: boolean;
    }
  /** The last leg of a route sent to someone else, when the leg before can only pay the signer: one transfer. */
  | { kind: "send"; token: Token }
  | { kind: "bridge"; action: BridgeAction }
  | { kind: "unwrap" }
  /** QIE → WQIE on QIE (WQIE's own deposit). */
  | { kind: "wrap" }
  /** One token for another on QIE, through QIEDEX (its Swap API builds the transaction; the user signs it). */
  | { kind: "dex"; from: Token; to: Token }
  /** WUSDC → QUSDC in QIE's vault (approve + depositAndMint), and back (burnAndWithdraw). */
  | { kind: "qusdc-mint" }
  | { kind: "qusdc-redeem" };

/** "local": both sides on QIE (a wrap, an unwrap or a QIEDEX swap). */
export type Direction = "in" | "out" | "local";

export function isQieSide(t: Pick<Token, "chainId">): boolean {
  return t.chainId === QIE_CHAIN_ID;
}

export function directionOf(from: Pick<Token, "chainId">, to: Pick<Token, "chainId">): Direction | null {
  if (!isQieSide(from) && isQieSide(to)) return "in";
  if (isQieSide(from) && !isQieSide(to)) return "out";
  if (isQieSide(from) && isQieSide(to)) return "local";
  return null;
}

/**
 * QIE-side tokens with a QIEDEX pool (WQIE paired with QUSDC, wUSDC.eth and wUSDT.eth; context/bridge/04 §4.1, checked
 * again 2026-11-29). WBNB and WETH have none on QIE: QIEDEX answers "no route". The live quote still decides.
 */
const DEX_TOKENS = new Set([NATIVE, QIE_CONTRACTS.wqie, QIE_CONTRACTS.qusdc, QIE_CONTRACTS.wusdcEth, QIE_CONTRACTS.wusdtEth].map((a) => a.toLowerCase()));

export const hasDexPool = (t: Pick<Token, "address">) => DEX_TOKENS.has(t.address.toLowerCase());

/** Why two QIE-side tokens can't swap on QIE (null when they can). */
export function localBlock(from: Token, to: Token): string | null {
  if (!isQieSide(from) || !isQieSide(to)) return null;
  const stuck = [from, to].find((t) => !DEX_TOKENS.has(t.address.toLowerCase()));
  return stuck ? COPY.noPool(stuck.symbol) : null;
}

const same = (a: Pick<Token, "chainId" | "address">, b: Pick<Token, "chainId" | "address">) => tokenKey(a) === tokenKey(b);

/** WQIE already on a lane chain (BNB Chain or Ethereum): it burns straight into QIE. */
export function laneWqieOf(t: Pick<Token, "chainId" | "address">): "bsc" | "eth" | null {
  if (same(t, FAR.bscWqie)) return "bsc";
  if (same(t, FAR.ethWqie)) return "eth";
  return null;
}

/** Which QIE lane a plan crosses (Ethereum when a bridge step touches Ethereum): stored on the transfer for resume. */
export function laneOfPlan(legs: readonly PlanLeg[]): "bsc" | "eth" {
  return legs.some((l) => l.kind === "bridge" && (l.action.chainId === ETHEREUM_CHAIN_ID || l.action.get.chainId === ETHEREUM_CHAIN_ID)) ? "eth" : "bsc";
}

/**
 * Every way one pair can go, best-known first: QIE leaves on either lane (ranked by what you keep), WQIE on a lane
 * chain burns straight in, and every other pair has one plan. Empty when no route exists.
 */
export function plansFor(from: Token, to: Token, recipient = false): PlanLeg[][] {
  const all = plainPlans(from, to);
  return recipient ? all.map((legs) => withRecipient(legs, to)) : all;
}

/**
 * Pay someone else at the end (rule 1, symmetry: every pair can): a final Relay leg pays them directly; anything
 * else that lands with the signer (QIE's bridge, a swap or wrap on QIE) is forwarded by one more transfer.
 */
export function withRecipient(legs: PlanLeg[], to: Token): PlanLeg[] {
  const last = legs.at(-1);
  if (last?.kind === "relay") return [...legs.slice(0, -1), { ...last, toRecipient: true }];
  return [...legs, { kind: "send", token: to }];
}

function plainPlans(from: Token, to: Token): PlanLeg[][] {
  const wqieLane = laneWqieOf(from);
  if (wqieLane && isQieSide(to) && hasDexPool(to)) {
    const burn: PlanLeg = { kind: "bridge", action: bridgeAction(wqieLane === "bsc" ? "bsc-burn-wqie" : "eth-burn-wqie") };
    if (isNative(to)) return [[burn]];
    if (to.address.toLowerCase() === QIE_CONTRACTS.wqie.toLowerCase()) return [[burn, { kind: "wrap" }]];
    return [[burn, { kind: "dex", from: QIE_SIDE[0], to }]];
  }
  const first = planFor(from, to);
  if (!first) return [];
  const dir = directionOf(from, to);
  // QIE's dollars and bridged stables also go through QIE's lane and a QIEDEX swap: faster, no Ethereum gas, but the
  // pool's price moves with size. Priced beside the 1:1 stable bridge; the one that keeps more wins (revamp A4).
  const viaLane = (t: Token) => isQieSide(t) && hasDexPool(t) && !isNative(t) && t.address.toLowerCase() !== QIE_CONTRACTS.wqie.toLowerCase();
  if (dir === "in" && viaLane(to) && !laneWqieOf(from)) {
    return [first, [{ kind: "relay", from, to: FAR.bscWqie, later: false }, { kind: "bridge", action: bridgeAction("bsc-burn-wqie") }, { kind: "dex", from: QIE_SIDE[0], to }]];
  }
  if (dir === "out" && viaLane(from)) {
    const lock = bridgeAction("qie-lock-bsc");
    const viaQie: PlanLeg[] = [{ kind: "dex", from, to: QIE_SIDE[0] }, { kind: "bridge", action: lock }];
    if (!same(lock.get, to)) viaQie.push({ kind: "relay", from: lock.get, to, later: true });
    return [first, viaQie];
  }
  // QIE (or WQIE, unwrapped first) can also leave on the Ethereum lane: WQIE on Ethereum, then Relay if needed.
  if (directionOf(from, to) === "out" && (isNative(from) || from.address.toLowerCase() === QIE_CONTRACTS.wqie.toLowerCase())) {
    const action = bridgeAction("qie-lock-eth");
    const viaEth: PlanLeg[] = [...(isNative(from) ? [] : [{ kind: "unwrap" as const }]), { kind: "bridge", action }];
    if (!same(action.get, to)) viaEth.push({ kind: "relay", from: action.get, to, later: true });
    return [first, viaEth];
  }
  return [first];
}

/** The plan a transfer took (its record keeps the lane): resume rebuilds exactly those legs. */
export function planVia(from: Token, to: Token, lane: string | null | undefined, recipient = false): PlanLeg[] | null {
  const all = plansFor(from, to, recipient);
  return all.find((legs) => laneOfPlan(legs) === lane) ?? all[0] ?? null;
}

/**
 * The legs for one pair, for every pair except "anything → native QIE / WQIE", which keeps its own engine (Relay to
 * WQIE on a lane, burn, release; src/engine/route.ts) and its server watcher. Returns null when no route exists.
 */
export function planFor(from: Token, to: Token): PlanLeg[] | null {
  const dir = directionOf(from, to);
  if (dir === "local") {
    if (same(from, to) || localBlock(from, to)) return null;
    const wqie = QIE_CONTRACTS.wqie.toLowerCase();
    if (isNative(from) && to.address.toLowerCase() === wqie) return [{ kind: "wrap" }];
    if (from.address.toLowerCase() === wqie && isNative(to)) return [{ kind: "unwrap" }];
    return [{ kind: "dex", from, to }];
  }
  if (dir === "in") {
    const symbol = to.address.toLowerCase();
    let action: BridgeAction | null = null;
    if (symbol === QIE_CONTRACTS.wbnb.toLowerCase()) action = bridgeAction("bsc-lock-bnb");
    else if (symbol === QIE_CONTRACTS.wethBridged.toLowerCase()) action = bridgeAction("eth-lock-eth");
    else if (symbol === QIE_CONTRACTS.wusdcEth.toLowerCase()) action = bridgeAction("eth-lock-stable", "usdc");
    else if (symbol === QIE_CONTRACTS.wusdtEth.toLowerCase()) action = bridgeAction("eth-lock-stable", "usdt");
    else if (symbol === QIE_CONTRACTS.qusdc.toLowerCase()) {
      action = bridgeAction("eth-lock-wusdc");
      return [...(same(from, action.give) ? [] : [{ kind: "relay" as const, from, to: action.give, later: false }]), { kind: "bridge", action }, { kind: "qusdc-mint" }];
    }
    if (!action) return null;
    return same(from, action.give) ? [{ kind: "bridge", action }] : [{ kind: "relay", from, to: action.give, later: false }, { kind: "bridge", action }];
  }
  if (dir === "out") {
    const address = from.address.toLowerCase();
    const legs: PlanLeg[] = [];
    let action: BridgeAction;
    if (isNative(from)) action = bridgeAction("qie-lock-bsc");
    else if (address === QIE_CONTRACTS.wqie.toLowerCase()) {
      legs.push({ kind: "unwrap" });
      action = bridgeAction("qie-lock-bsc");
    } else if (address === QIE_CONTRACTS.wbnb.toLowerCase()) action = bridgeAction("qie-burn-wbnb");
    else if (address === QIE_CONTRACTS.wethBridged.toLowerCase()) action = bridgeAction("qie-burn-weth");
    else if (address === QIE_CONTRACTS.wusdcEth.toLowerCase()) action = bridgeAction("qie-burn-stable", "usdc");
    else if (address === QIE_CONTRACTS.wusdtEth.toLowerCase()) action = bridgeAction("qie-burn-stable", "usdt");
    else if (address === QIE_CONTRACTS.qusdc.toLowerCase()) {
      legs.push({ kind: "qusdc-redeem" });
      action = bridgeAction("qie-burn-wusdc");
    } else return null;
    legs.push({ kind: "bridge", action });
    if (!same(action.get, to)) legs.push({ kind: "relay", from: action.get, to, later: true });
    return legs;
  }
  return null;
}

/** "Anything off QIE → native QIE or WQIE on QIE" runs on the lane engine (Relay → WQIE → burn → release). */
export function isLanePair(to: Pick<Token, "chainId" | "address">, from?: Pick<Token, "chainId" | "address"> | null): boolean {
  if (from && (isQieSide(from) || laneWqieOf(from))) return false;
  return to.chainId === QIE_CHAIN_ID && (isNative(to) || to.address.toLowerCase() === QIE_CONTRACTS.wqie.toLowerCase());
}

const BY_SYMBOL: Record<string, string> = { USDC: LOGO.usdc, USDT: LOGO.usdt, ETH: LOGO.eth, WETH: LOGO.eth, BNB: LOGO.bnb, WBNB: LOGO.bnb, QIE: LOGO.qie, WQIE: LOGO.qie, "wUSDC.eth": LOGO.usdc, "wUSDT.eth": LOGO.usdt, WUSDC: LOGO.usdc };

/** A logo for a token known only by chain, address and symbol (a server record): QIE's own list first, then by symbol. */
export function logoFor(chainId: number, address: string, symbol: string): string | undefined {
  const known = [...QIE_SIDE, ...Object.values(FAR)].find((t) => t.chainId === chainId && t.address.toLowerCase() === address.toLowerCase());
  return known?.logo ?? BY_SYMBOL[symbol] ?? (symbol === "QUSDC" ? "/tokens/qusdc.webp" : undefined);
}
