import "server-only";

import { type Address, erc20Abi, formatUnits } from "viem";

import { COPY } from "@/config/copy";
import { GAS, QIE_KEEP_WEI } from "@/config/gas";
import { QIE_CHAIN_ID } from "@/config/qie";
import { chainById, findChain } from "@/engine/chains";
import { ETHEREUM_CHAIN_ID } from "@/engine/lanes";
import { type BridgeAction, type PlanLeg, plansFor } from "@/engine/pairs";
import { conditionsFor, type Condition, ETH_LANE_MARGIN, ETH_LANE_MAX_PER_TX, formatDuration, type Leg, rankRoutes, type Route, sizeFix } from "@/engine/route";
import type { RouterQuote } from "@/engine/routers/types";
import { isNative, type Token } from "@/engine/tokens";
import { PRICE_ONLY_ADDRESS, vmOf } from "@/engine/vm";
import { publicClient } from "@/server/chain/clients";
import { laneSnapshot, laneState } from "@/server/lanes";
import { prices } from "@/server/prices";

import { signaturesFor } from "./approvals";
import { gasPlan, type SignStep, sizeOf, sourceStep, wantsPermit } from "./gas";
import { originOf } from "./addresses";
import type { QuoteResult, Unavailable } from "./index";
import { dexBands, dexQuote, quoteLocal } from "./local";
import { relayQuote, RouterError } from "./relay";
import { roomyMinimum } from "./minimum";

/**
 * Prices every QIE-bridge route that isn't "anything → native QIE" (that one is src/server/quote/index.ts):
 * WBNB / WETH / wUSDC.eth / wUSDT.eth into QIE (Relay to BNB, ETH, USDC or USDT, then QIE's bridge), and QIE or
 * those tokens back out (QIE's bridge, then Relay to anything). A Relay leg after a bridge step is quoted now for the
 * price and again when it runs.
 */

const laneOf = (chainId: number) => (chainId === ETHEREUM_CHAIN_ID ? "eth" : "bsc") as "eth" | "bsc";

function priceKey(t: Token): string | null {
  const chain = findChain(t.chainId);
  if (!chain) return null;
  if (isNative(t)) return chain.nativePriceKey;
  return chain.llamaChain ? `${chain.llamaChain}:${t.address.toLowerCase()}` : null;
}

/** Gas a native coin keeps back for the user's own next call on that chain (twice today's price, at least 1 gwei). */
async function nativeReserve(chainId: number, gas: bigint): Promise<bigint> {
  if (chainId === QIE_CHAIN_ID) return QIE_KEEP_WEI;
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
        : l.kind === "dex"
          ? [{ kind: "router", provider: "QIEDEX", fromChainId: QIE_CHAIN_ID, toChainId: QIE_CHAIN_ID }]
          : [],
  );

const afterFee = (x: bigint, bps: number) => x - (x * BigInt(bps)) / 10_000n;

export interface PlanInput {
  from: Token;
  to: Token;
  amount: bigint;
  user?: Address;
  recipient?: string;
  origin?: string;
  placeholder: Address;
  slippageBps: number | null;
  ip: string | null;
}

/** An ERC-20 approve before the bridge's own call (the stable routes). */
const APPROVE_GAS = 46_000n;

/** Every way the pair can go (QIE out on either lane), each priced, ranked by what you keep. */
export async function quotePlan(input: PlanInput, signal: AbortSignal): Promise<QuoteResult> {
  // Both sides on QIE: a wrap, an unwrap or a QIEDEX swap (no bridge step).
  if (input.from.chainId === QIE_CHAIN_ID && input.to.chainId === QIE_CHAIN_ID) return quoteLocal(input, signal);
  // A Solana, Tron or TON destination is always paid by Relay to an address there (never the EVM signer).
  const all = plansFor(input.from, input.to, Boolean(input.recipient) || vmOf(input.to.chainId) !== "evm");
  if (!all.length) return { routes: [], unavailable: [], notices: [COPY.noPair], quotedAt: Date.now() };
  const settled = await Promise.allSettled(all.map((legs) => quoteLegs(input, legs, signal)));
  const done = settled.filter((r): r is PromiseFulfilledResult<QuoteResult> => r.status === "fulfilled").map((r) => r.value);
  // Only when every way failed is it the router's fault (a 502 upstream); one lane failing leaves the other.
  if (!done.length) throw (settled[0] as PromiseRejectedResult).reason;
  return {
    routes: rankRoutes(done.flatMap((r) => r.routes)),
    unavailable: done.flatMap((r) => r.unavailable),
    notices: [...new Set(done.flatMap((r) => r.notices))],
    quotedAt: Date.now(),
  };
}

/** QIE's lane limits for a bridge step that crosses a lane directly (QIE out via Ethereum, WQIE burned straight in). */
async function laneLimits(action: BridgeAction, amount: bigint, input: PlanInput): Promise<Condition[]> {
  if (action.id !== "qie-lock-eth" && action.id !== "bsc-burn-wqie" && action.id !== "eth-burn-wqie") return [];
  const lanes = laneSnapshot(await laneState());
  const qie = Number(formatUnits(amount, 18));
  const size = sizeOf(input.from, input.amount);
  if (action.id !== "qie-lock-eth") {
    const lane = action.id === "bsc-burn-wqie" ? "bsc" : "eth";
    return conditionsFor({ lane, swapImpactPct: null, usdIn: null } as unknown as RouterQuote, qie, lanes, size);
  }
  const left = lanes.eth.outLeftQie ?? null;
  if (qie > ETH_LANE_MAX_PER_TX) return [{ id: "eth-cap", copy: COPY.ethPerTx(ETH_LANE_MAX_PER_TX.toLocaleString("en")), blocks: true, fix: sizeFix(size, ETH_LANE_MAX_PER_TX / qie) }];
  if (left !== null && qie * ETH_LANE_MARGIN > left)
    return [{ id: "eth-cap", copy: COPY.ethCap(Math.floor(left).toLocaleString("en"), formatDuration(lanes.eth.resetsInSeconds || 86_400)), blocks: true, fix: sizeFix(size, left / ETH_LANE_MARGIN / qie) }];
  return [];
}

async function quoteLegs(input: PlanInput, legs: PlanLeg[], signal: AbortSignal): Promise<QuoteResult> {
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
  // Gasless USDC for a first Relay leg when the person lacks the source chain's coin.
  const usePermit = legs[0].kind === "relay" ? await wantsPermit(input.from, input.user).catch(() => false) : false;

  const relayCall = async (from: Token, to: Token, amount: bigint, first: boolean, payee: string = user) =>
    relayQuote(
      {
        user,
        recipient: payee,
        origin: first ? originOf(input) : undefined,
        originChainId: from.chainId,
        originCurrency: from.address,
        destinationChainId: to.chainId,
        destinationCurrency: to.address,
        amount: amount.toString(),
        // USDC/USDT on Ethereum need ETH for the approve and lock, and a WQIE burn needs the lane chain's coin: Relay
        // brings a little with the fill (Relay accepted $0.02 on BNB Chain, 2026-11-29).
        topupGasUsd6:
          from.chainId !== bridge.chainId && to.chainId === bridge.chainId
            ? bridge.approve
              ? 1_500_000
              : bridge.id === "bsc-burn-wqie"
                ? 30_000
                : bridge.id === "eth-burn-wqie"
                  ? 200_000
                  : null
            : null,
        slippageBps: input.slippageBps,
        lane: laneOf(to.chainId),
        usePermit: first && usePermit,
      },
      signal,
    );

  try {
    if (legs[0].kind === "relay") {
      // In: Relay brings BNB / ETH / USDC / USDT to the user's own address, then the user locks it in QIE's bridge.
      relay = await relayCall(input.from, bridge.give, input.amount, true);
      const keep = isNative(bridge.give) ? await nativeReserve(bridge.chainId, bridge.gas) : 0n;
      bridgeIn = relay.amountOut > keep ? relay.amountOut - keep : 0n;
      out = afterFee(bridgeIn, bridge.feeBps);
      outMin = afterFee(relay.amountOutMin > keep ? relay.amountOutMin - keep : 0n, bridge.feeBps);
    } else {
      // The bridge step first (after any steps on QIE): what reaches it, less the bridge's fee. Native QIE handed to the
      // bridge keeps its gas back, also when an unwrap or a swap made it: the lock can't leave the wallet empty.
      let reaching = input.amount;
      for (const pre of legs.slice(0, legs.findIndex((l) => l.kind === "bridge"))) {
        if (pre.kind !== "dex") continue; // unwrap and the QUSDC vault are 1:1
        const q = await dexQuote(pre.from, pre.to, reaching, input.slippageBps ?? 100, signal);
        if ("error" in q) return { routes: [], unavailable: [{ id: `plan:${bridge.id}`, label: `via ${viaName}`, legs: legView(legs), reason: "no-route", copy: COPY.dexCantFill(q.error), minAmount: null }], notices: [], quotedAt: Date.now() };
        conditions.push(...dexBands(q.priceImpactPct, input));
        reaching = BigInt(q.amountOut);
      }
      const keep = isNative(bridge.give) ? await nativeReserve(bridge.chainId, bridge.gas) : 0n;
      bridgeIn = reaching > keep ? reaching - keep : 0n;
      const far = afterFee(bridgeIn, bridge.feeBps);
      if (relayLeg) {
        const farKeep = isNative(relayLeg.from) ? await nativeReserve(relayLeg.from.chainId, 150_000n) : 0n;
        const toVm = vmOf(relayLeg.to.chainId);
        const payee = relayLeg.toRecipient ? (input.recipient ?? (toVm === "evm" ? user : PRICE_ONLY_ADDRESS[toVm])) : user;
        relay = await relayCall(relayLeg.from, relayLeg.to, far > farKeep ? far - farKeep : 0n, false, payee);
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
      unavailable.push({ id: `plan:${bridge.id}`, label: `via ${viaName}`, legs: legView(legs), reason: "too-small", copy: COPY.belowMinShort(min), minAmount: min });
      return { routes: [], unavailable, notices: [], quotedAt: Date.now() };
    }
    if (error instanceof RouterError && error.status < 500) {
      unavailable.push({ id: `plan:${bridge.id}`, label: `via ${viaName}`, legs: legView(legs), reason: "no-route", copy: error.message, minAmount: null });
      return { routes: [], unavailable, notices: [], quotedAt: Date.now() };
    }
    throw error;
  }

  // WQIE burned straight into QIE, then swapped there (QIEDEX): what lands is the swap's output. The QIE that
  // arrives keeps its own swap fee back.
  const core = legs.filter((l) => l.kind !== "send");
  const tail = core.at(-1);
  if (tail?.kind === "dex" && bridge.get.chainId === QIE_CHAIN_ID && isNative(bridge.get)) {
    const keep = QIE_KEEP_WEI;
    const into = out > keep ? out - keep : 0n;
    const q = await dexQuote(tail.from, tail.to, into, input.slippageBps ?? 100, signal);
    if ("error" in q) return { routes: [], unavailable: [{ id: `plan:${bridge.id}`, label: `via ${viaName}`, legs: legView(legs), reason: "no-route", copy: COPY.dexCantFill(q.error), minAmount: null }], notices: [], quotedAt: Date.now() };
    out = BigInt(q.amountOut);
    outMin = BigInt(q.minAmountOut);
    conditions.push(...dexBands(q.priceImpactPct, input));
  }
  conditions.push(...(await laneLimits(bridge, bridgeIn, input)));
  // Forwarded to someone else at the end: a native coin keeps that send's own fee back, so they get a little less.
  const send = legs.at(-1);
  if (send?.kind === "send" && isNative(send.token)) {
    const keep = send.token.chainId === QIE_CHAIN_ID ? QIE_KEEP_WEI : await nativeReserve(send.token.chainId, GAS.qie.send);
    out = out > keep ? out - keep : 0n;
    outMin = outMin > keep ? outMin - keep : 0n;
  }

  // QIE's bridge pays a burn out of what it holds on the far chain.
  const reserve = await farReserve(bridge).catch(() => null);
  const farOut = afterFee(bridgeIn, bridge.feeBps);
  if (reserve !== null && farOut > reserve) {
    const max = Number(formatUnits(reserve, bridge.get.decimals)).toLocaleString("en", { maximumFractionDigits: 4 });
    conditions.push({ id: "bridge-reserve", copy: COPY.bridgeReserve(max, bridge.get.symbol, chainById(bridge.get.chainId).name), blocks: true, fix: sizeFix(sizeOf(input.from, input.amount), Number(reserve) / Number(farOut)) });
  }

  // Gas on every chain the person signs on, leg by leg (revamp spine 2).
  const gas = await gasPlan(signSteps(input, legs, bridge, relay), { user: input.user, ip: input.ip });
  conditions.push(...gas.conditions);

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
  // Exact: an approve counts only when the allowance is short (USDT on Ethereum may need a reset first).
  const signatures = await signaturesFor(legs, legs.map((l) => (l.kind === "bridge" || l.kind === "qusdc-mint" ? bridgeIn : input.amount)), relay, input.user);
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
    gas: gas.lines,
    tags: [],
  };
  return { routes: [route], unavailable, notices: [], quotedAt: Date.now() };
}

/**
 * Every signature of a plan, as the gas planner sees it: the first leg spends what the person holds; a leg after a
 * bridge step or a Relay fill spends what arrived (its native coin keeps the fee back, a token's cover comes then).
 */
function signSteps(input: PlanInput, legs: PlanLeg[], bridge: BridgeAction, relay: RouterQuote | null): SignStep[] {
  return legs.map((leg, i): SignStep => {
    const first = i === 0;
    // Forwarding to the recipient: a native coin that just landed pays its own send; a token needs the chain's coin.
    if (leg.kind === "send") return isNative(leg.token) ? { chainId: leg.token.chainId, units: GAS.qie.send, arrives: true } : { chainId: leg.token.chainId, units: GAS.qie.send, later: true };
    if (leg.kind === "relay") {
      if (first) return sourceStep(input.from, input.amount, relay?.steps ?? [], input.origin);
      return isNative(leg.from) ? { chainId: leg.from.chainId, units: GAS.relayNative, arrives: true } : { chainId: leg.from.chainId, units: GAS.relaySource, later: true };
    }
    if (leg.kind === "bridge") {
      const units = leg.action.gas + (leg.action.approve ? APPROVE_GAS : 0n);
      // A native input to QIE's bridge locks the amount less its reserve (the quote kept the fee back already).
      if (first) return isNative(input.from) ? { chainId: leg.action.chainId, units, arrives: true } : { chainId: leg.action.chainId, units, spends: input.from.address };
      // After Relay brought BNB/ETH (kept back by the quote) or USDC/USDT (Relay's top-up came with it).
      if (isNative(leg.action.give)) return { chainId: leg.action.chainId, units, arrives: true };
      return { chainId: leg.action.chainId, units, covered: relay?.gasTopup ? "relay" : undefined, later: true };
    }
    const units = GAS.qie[leg.kind === "dex" ? "dex" : leg.kind];
    // Native QIE that a bridge step just delivered pays this step's fee itself.
    const prev = legs[i - 1];
    if (prev?.kind === "bridge" && prev.action.get.chainId === QIE_CHAIN_ID && isNative(prev.action.get)) return { chainId: QIE_CHAIN_ID, units, arrives: true };
    if (first) return isNative(input.from) ? { chainId: QIE_CHAIN_ID, units, nativeIn: input.amount } : { chainId: QIE_CHAIN_ID, units, spends: input.from.address };
    // QIE after an unwrap pays its own way; a mint after the bridge lands needs QIE the person may not have.
    return leg.kind === "unwrap" || bridge.chainId === QIE_CHAIN_ID ? { chainId: QIE_CHAIN_ID, units, arrives: legs[i - 1]?.kind === "unwrap" } : { chainId: QIE_CHAIN_ID, units, later: true };
  });
}

