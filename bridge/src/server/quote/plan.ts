import "server-only";

import { type Address, erc20Abi, formatUnits, parseEther } from "viem";

import { QIE_CHAIN_ID } from "@/config/qie";
import { chainById, findChain } from "@/engine/chains";
import { ETHEREUM_CHAIN_ID } from "@/engine/lanes";
import { type BridgeAction, type PlanLeg, planFor } from "@/engine/pairs";
import { type Condition, type Leg, rankRoutes, type Route } from "@/engine/route";
import type { RouterQuote } from "@/engine/routers/types";
import { isNative, type Token } from "@/engine/tokens";
import { publicClient } from "@/server/chain/clients";
import { prices } from "@/server/prices";

import type { QuoteResult, Unavailable } from "./index";
import { quoteLocal } from "./local";
import { relayQuote, RouterError } from "./relay";
import { roomyMinimum } from "./minimum";

/**
 * Prices every QIE-bridge route that isn't "anything → native QIE" (that one is src/server/quote/index.ts):
 * WBNB / WETH / wUSDC.eth / wUSDT.eth into QIE (Relay to BNB, ETH, USDC or USDT, then QIE's bridge), and QIE or
 * those tokens back out (QIE's bridge, then Relay to anything). A Relay leg after a bridge step is quoted now for the
 * price and again when it runs.
 */

/** Native QIE kept back for gas on QIE (QIE gas is ~1 gwei). */
const QIE_GAS_RESERVE = parseEther("0.01");

const laneOf = (chainId: number) => (chainId === ETHEREUM_CHAIN_ID ? "eth" : "bsc") as "eth" | "bsc";

function priceKey(t: Token): string | null {
  const chain = findChain(t.chainId);
  if (!chain) return null;
  if (isNative(t)) return chain.nativePriceKey;
  return chain.llamaChain ? `${chain.llamaChain}:${t.address.toLowerCase()}` : null;
}

/** Gas a native coin keeps back for the user's own next call on that chain (twice today's price, at least 1 gwei). */
async function nativeReserve(chainId: number, gas: bigint): Promise<bigint> {
  if (chainId === QIE_CHAIN_ID) return QIE_GAS_RESERVE;
  const price = await publicClient(chainId).getGasPrice();
  return gas * (price > 1_000_000_000n ? price : 1_000_000_000n) * 2n;
}

/** What QIE's bridge holds to pay out on the far chain (a burn on QIE is only paid from it). */
async function farReserve(action: BridgeAction): Promise<bigint | null> {
  if (!action.id.startsWith("qie-burn")) return null;
  const client = publicClient(action.get.chainId);
  const holder = action.farContract;
  return isNative(action.get)
    ? client.getBalance({ address: holder })
    : client.readContract({ address: action.get.address as Address, abi: erc20Abi, functionName: "balanceOf", args: [holder] });
}

const legView = (legs: PlanLeg[]): Leg[] =>
  legs.flatMap((l): Leg[] =>
    l.kind === "relay"
      ? [{ kind: "router", provider: "Relay", fromChainId: l.from.chainId, toChainId: l.to.chainId }]
      : l.kind === "bridge"
        ? [{ kind: "lane-burn", provider: "QIE Bridge", fromChainId: l.action.chainId, toChainId: l.action.get.chainId }]
        : [],
  );

const afterFee = (x: bigint, bps: number) => x - (x * BigInt(bps)) / 10_000n;

export interface PlanInput {
  from: Token;
  to: Token;
  amount: bigint;
  user?: Address;
  placeholder: Address;
  slippageBps: number | null;
}

export async function quotePlan(input: PlanInput, signal: AbortSignal): Promise<QuoteResult> {
  // Both sides on QIE: a wrap, an unwrap or a QIEDEX swap (no bridge step).
  if (input.from.chainId === QIE_CHAIN_ID && input.to.chainId === QIE_CHAIN_ID) return quoteLocal(input, signal);
  const legs = planFor(input.from, input.to);
  if (!legs) return { routes: [], unavailable: [], notices: ["No route between these two tokens"], quotedAt: Date.now() };
  const bridge = legs.find((l): l is Extract<PlanLeg, { kind: "bridge" }> => l.kind === "bridge")!.action;
  const relayLeg = legs.find((l): l is Extract<PlanLeg, { kind: "relay" }> => l.kind === "relay");
  const user = input.user ?? input.placeholder;
  const unavailable: Unavailable[] = [];
  const conditions: Condition[] = [];
  const viaName = chainById(bridge.chainId === QIE_CHAIN_ID ? bridge.get.chainId : bridge.chainId).name;

  let relay: RouterQuote | null = null;
  let out: bigint;
  let outMin: bigint;
  let bridgeIn: bigint; // what reaches the bridge step

  const relayCall = async (from: Token, to: Token, amount: bigint) =>
    relayQuote(
      {
        user,
        recipient: user,
        originChainId: from.chainId,
        originCurrency: from.address,
        destinationChainId: to.chainId,
        destinationCurrency: to.address,
        amount: amount.toString(),
        // USDC/USDT on Ethereum need ETH for the approve and lock: Relay brings a little with the fill.
        topupGasUsd6: bridge.approve && from.chainId !== bridge.chainId && to.chainId === bridge.chainId ? 1_500_000 : null,
        slippageBps: input.slippageBps,
        lane: laneOf(to.chainId),
      },
      signal,
    );

  try {
    if (legs[0].kind === "relay") {
      // In: Relay brings BNB / ETH / USDC / USDT to the user's own address, then the user locks it in QIE's bridge.
      relay = await relayCall(input.from, bridge.give, input.amount);
      const keep = isNative(bridge.give) ? await nativeReserve(bridge.chainId, bridge.gas) : 0n;
      bridgeIn = relay.amountOut > keep ? relay.amountOut - keep : 0n;
      out = afterFee(bridgeIn, bridge.feeBps);
      outMin = afterFee(relay.amountOutMin > keep ? relay.amountOutMin - keep : 0n, bridge.feeBps);
    } else {
      // The bridge step first: what the user hands in (a native keeps its gas back), less the bridge's fee.
      const keep = isNative(input.from) ? await nativeReserve(input.from.chainId, bridge.gas) : 0n;
      bridgeIn = input.amount > keep ? input.amount - keep : 0n;
      const far = afterFee(bridgeIn, bridge.feeBps);
      if (relayLeg) {
        const farKeep = isNative(relayLeg.from) ? await nativeReserve(relayLeg.from.chainId, 150_000n) : 0n;
        relay = await relayCall(relayLeg.from, relayLeg.to, far > farKeep ? far - farKeep : 0n);
        out = relay.amountOut;
        outMin = relay.amountOutMin;
      } else {
        out = far;
        outMin = far;
      }
    }
  } catch (error) {
    if (error instanceof RouterError && error.minAmount) {
      // A minimum on the far side of a bridge step is in that token; the bridge is 1:1 less its fee.
      const scale = legs[0].kind === "relay" ? 1 : 1 / (1 - bridge.feeBps / 10_000);
      const min = roomyMinimum(String(Number(error.minAmount) * scale));
      unavailable.push({ id: `plan:${bridge.id}`, label: `via ${viaName}`, legs: legView(legs), reason: "too-small", copy: `Needs at least ${min}`, minAmount: min });
      return { routes: [], unavailable, notices: [], quotedAt: Date.now() };
    }
    if (error instanceof RouterError && error.status < 500) {
      unavailable.push({ id: `plan:${bridge.id}`, label: `via ${viaName}`, legs: legView(legs), reason: "no-route", copy: error.message, minAmount: null });
      return { routes: [], unavailable, notices: [error.message], quotedAt: Date.now() };
    }
    throw error;
  }

  // QIE's bridge pays a burn out of what it holds on the far chain.
  const reserve = await farReserve(bridge).catch(() => null);
  const farOut = afterFee(bridgeIn, bridge.feeBps);
  if (reserve !== null && farOut > reserve) {
    conditions.push({ id: "bridge-reserve", copy: `QIE's bridge can pay out ${Number(formatUnits(reserve, bridge.get.decimals)).toLocaleString("en", { maximumFractionDigits: 4 })} ${bridge.get.symbol} on ${chainById(bridge.get.chainId).name} right now`, blocks: true });
  }
  // A token handed in on QIE still needs a little QIE for gas there.
  if (input.user && bridge.chainId === QIE_CHAIN_ID && !isNative(input.from)) {
    const qie = await publicClient(QIE_CHAIN_ID).getBalance({ address: input.user }).catch(() => null);
    if (qie !== null && qie < parseEther("0.001")) conditions.push({ id: "qie-gas", copy: "You need a little QIE on QIE for this step's gas (0.001 QIE is plenty)", blocks: true });
  }

  const keys = [priceKey(input.from), priceKey(input.to), priceKey(bridge.give), priceKey(bridge.get)].filter((k): k is string => Boolean(k));
  const usd = await prices(keys).catch(() => ({}) as Record<string, number>);
  const priceOf = (t: Token) => {
    const k = priceKey(t);
    return k && usd[k] !== undefined ? usd[k] : null;
  };
  const inPrice = priceOf(input.from) ?? priceOf(bridge.give);
  const outPrice = priceOf(input.to) ?? priceOf(bridge.give);
  const usdIn = relay?.usdIn ?? (inPrice === null ? null : Number(formatUnits(input.amount, input.from.decimals)) * inPrice);
  const usdOut = relay && legs.at(-1)?.kind === "relay" ? relay.usdOut : outPrice === null ? null : Number(formatUnits(out, input.to.decimals)) * outPrice;
  const signatures = legs.reduce((n, l) => n + (l.kind === "relay" ? (relay?.steps.length ?? 2) : l.kind === "bridge" ? (l.action.approve ? 2 : 1) : 1), 0);
  const feeUsd = usdIn !== null && bridge.feeBps ? (usdIn * bridge.feeBps) / 10_000 : 0;

  const route: Route = {
    id: `plan:${bridge.id}`,
    kind: "plan",
    to: input.to,
    viaChainId: bridge.chainId === QIE_CHAIN_ID ? bridge.get.chainId : bridge.chainId,
    plan: legs,
    router: "relay",
    lane: laneOf(bridge.chainId === QIE_CHAIN_ID ? bridge.get.chainId : bridge.chainId),
    legs: legView(legs),
    qieOut: out,
    qieOutMin: outMin,
    usdIn,
    usdOut,
    costs: [
      ...(relay ? [{ label: "Relay fee", usd: relay.fees.relayerUsd + relay.fees.appUsd }, { label: "Network fee", usd: relay.fees.gasUsd }] : []),
      ...(relay?.gasTopup ? [{ label: `Gas on ${chainById(bridge.chainId).name} for your bridge step`, usd: relay.gasTopup.usd }] : []),
      { label: `QIE Bridge fee (${bridge.feeBps / 100}%)`, usd: feeUsd },
      { label: "Todoku fee", usd: 0 },
    ],
    totalImpactPct: relay?.totalImpactPct ?? null,
    swapImpactPct: relay?.swapImpactPct ?? null,
    etaSeconds: (relay?.etaSeconds ?? 0) + bridge.medianSeconds + (legs.some((l) => l.kind === "unwrap") ? 8 : 0),
    signatures,
    steps: legs[0].kind === "relay" && relay ? relay.steps : [],
    requestId: legs[0].kind === "relay" && relay ? relay.requestId : null,
    gasTopup: relay?.gasTopup ?? null,
    conditions,
    tags: [],
  };
  return { routes: rankRoutes([route]), unavailable, notices: [], quotedAt: Date.now() };
}

