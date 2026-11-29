import "server-only";

import { and, count, eq, gte, ne } from "drizzle-orm";
import { type Address, erc20Abi, formatEther, formatUnits } from "viem";

import { COPY } from "@/config/copy";
import { DRIP } from "@/config/drip";
import { serverEnv } from "@/config/env";
import { GAS, VM_COVER_NEED } from "@/config/gas";
import { QIE_CHAIN_ID, QIE_CONTRACTS } from "@/config/qie";
import { chainById, findChain } from "@/engine/chains";
import { legState } from "@/engine/legs";
import { LANE_INFO } from "@/engine/route";
import type { LaneId } from "@/engine/routers/types";
import { NON_EVM_TOKENS } from "@/engine/non-evm-tokens";
import { isNative } from "@/engine/tokens";
import { NON_EVM_NATIVE, vmOf } from "@/engine/vm";
import { dripAccount } from "@/server/chain/signer";
import { publicClient } from "@/server/chain/clients";
import { db } from "@/server/db/client";
import { drips } from "@/server/db/schema";
import { prices } from "@/server/prices";
import type { TransferRow } from "@/server/transfers/store";
import { vmBalances } from "@/server/vm/balances";
import { solanaDripAddress, tronDripAddress } from "@/server/vm/send";

/**
 * Fee cover: may Todoku's fee-cover wallet send this person a little gas on this chain? Only for a reason the chain
 * proves (a fill that delivered $2+, a bridge leg that landed, or $2+ of the token they're about to send there), only
 * when they lack the gas, once per address per chain per day, inside per-chain and per-visitor caps, and only while
 * the wallet itself holds enough. One gate for every reason, so the card can ask it before Start (dry run).
 */

export type DripVerdict = { ok: true; chainId: number; amountWei: bigint; reason: string } | { ok: false; copy: string; status: number };

const DAY_MS = 24 * 60 * 60_000;

/** USD price keys for tokens on QIE (no price index lists them): the asset each one stands for. */
const QIE_PRICE: Record<string, string | number> = {
  [QIE_CONTRACTS.wqie.toLowerCase()]: "coingecko:qie",
  [QIE_CONTRACTS.wbnb.toLowerCase()]: "coingecko:binancecoin",
  [QIE_CONTRACTS.wethBridged.toLowerCase()]: "coingecko:ethereum",
  [QIE_CONTRACTS.qusdc.toLowerCase()]: 1,
  [QIE_CONTRACTS.wusdcEth.toLowerCase()]: 1,
  [QIE_CONTRACTS.wusdtEth.toLowerCase()]: 1,
  "0xa6d5bade588699ad37dc29110aca0852575e26cb": 1, // WUSDC, QUSDC's backing
};

async function tokenUsd(chainId: number, token: string): Promise<number | null> {
  const chain = findChain(chainId);
  if (!chain) return null;
  if (isNative({ address: token })) return (await prices([chain.nativePriceKey]))[chain.nativePriceKey] ?? null;
  const fixed = chainId === QIE_CHAIN_ID ? QIE_PRICE[token.toLowerCase()] : undefined;
  if (typeof fixed === "number") return fixed;
  const key = typeof fixed === "string" ? fixed : chain.llamaChain ? `${chain.llamaChain}:${token.toLowerCase()}` : null;
  return key ? ((await prices([key]))[key] ?? null) : null;
}

/** What `user` holds of `token` on `chainId`, in USD (null when it can't be read or priced). */
export async function holdingUsd(chainId: number, token: string, user: Address): Promise<number | null> {
  const client = publicClient(chainId);
  const [raw, decimals, price] = await Promise.all([
    isNative({ address: token })
      ? client.getBalance({ address: user })
      : client.readContract({ address: token as Address, abi: erc20Abi, functionName: "balanceOf", args: [user] }),
    isNative({ address: token }) ? Promise.resolve(18) : client.readContract({ address: token as Address, abi: erc20Abi, functionName: "decimals" }),
    tokenUsd(chainId, token),
  ]).catch(() => [null, null, null] as const);
  if (raw === null || decimals === null || price === null) return null;
  return Number(formatUnits(raw, decimals)) * price;
}

/** The gas this step needs on this chain: units × live price × margin, never under the chain's floor in USD. */
export async function gasNeed(chainId: number, units: bigint): Promise<{ wei: bigint; price: number | null }> {
  const chain = chainById(chainId);
  const [gasPrice, price] = await Promise.all([publicClient(chainId).getGasPrice(), prices([chain.nativePriceKey]).then((p) => p[chain.nativePriceKey] ?? null)]);
  let wei = (gasPrice * units * BigInt(Math.round(GAS.margin * 100))) / 100n;
  const floorUsd = DRIP.minUsd[chainId];
  if (price && floorUsd) {
    const floor = BigInt(Math.ceil((floorUsd / price) * 1e18));
    if (floor > wei) wei = floor;
  }
  return { wei, price };
}

interface GateInput {
  user: Address;
  chainId: number;
  /** Native base units the step needs (with margin). */
  need: bigint;
  ip: string | null;
}

/** The checks every cover shares; `amountWei` tops the person up to `need`. */
export async function coverGate(g: GateInput): Promise<DripVerdict> {
  const chain = findChain(g.chainId);
  const disabled = (serverEnv().DRIP_DISABLED_CHAINS ?? "").split(",").map((x) => Number(x.trim()));
  if (!chain || disabled.includes(g.chainId) || DRIP.maxUsd[g.chainId] === undefined || !serverEnv().DRIP_KEY) return { ok: false, copy: COPY.dripEmpty, status: 409 };

  const client = publicClient(g.chainId);
  const [balance, mine, nativePrice] = await Promise.all([
    client.getBalance({ address: g.user }),
    client.getBalance({ address: dripAccount().address }),
    prices([chain.nativePriceKey]).then((p) => p[chain.nativePriceKey] ?? null),
  ]);
  if (balance >= g.need) return { ok: false, copy: COPY.gasHeld, status: 409 };
  const amountWei = g.need - balance;
  if (nativePrice !== null && Number(formatEther(amountWei)) * nativePrice > DRIP.maxUsd[g.chainId]) return { ok: false, copy: COPY.dripEmpty, status: 409 };
  // The wallet keeps enough for its own send.
  if (mine < amountWei * 2n) return { ok: false, copy: COPY.dripEmpty, status: 409 };

  const limited = await limits(g.user.toLowerCase(), g.chainId, g.ip);
  return limited ?? { ok: true, chainId: g.chainId, amountWei, reason: "" };
}

/** Once per address per chain per day, a daily cap per chain, a cap per visitor: null when within all three. */
async function limits(address: string, chainId: number, ip: string | null): Promise<DripVerdict | null> {
  const since = new Date(Date.now() - DAY_MS);
  const live = ne(drips.status, "refused");
  const [[byAddress], [byChain], [byIp]] = await Promise.all([
    db().select({ n: count() }).from(drips).where(and(eq(drips.toAddress, address), eq(drips.chainId, chainId), gte(drips.createdAt, since), live)),
    db().select({ n: count() }).from(drips).where(and(eq(drips.chainId, chainId), gte(drips.createdAt, since), live)),
    ip ? db().select({ n: count() }).from(drips).where(and(eq(drips.ip, ip), gte(drips.createdAt, since), live)) : Promise.resolve([{ n: 0 }]),
  ]);
  if (byAddress.n > 0) return { ok: false, copy: COPY.dripUsed(chainById(chainId).name), status: 429 };
  if (byChain.n >= DRIP.dailyCapPerChain || byIp.n >= DRIP.perIpPerDay) return { ok: false, copy: COPY.dripEmpty, status: 429 };
  return null;
}

/**
 * Gas before a token send from Solana or Tron (revamp R4): the sender holds enough of that token there (Tron asks
 * more: its cover costs more) and too little of the chain's coin. Read through the same readers as the balances API;
 * sent from Todoku's Solana keypair or the fee-cover key's Tron address.
 */
export async function evaluateVmStepDrip(input: { user: string; chainId: number; token: string; ip: string | null }): Promise<DripVerdict> {
  const vm = vmOf(input.chainId);
  const need = VM_COVER_NEED[input.chainId];
  const disabled = (serverEnv().DRIP_DISABLED_CHAINS ?? "").split(",").map((x) => Number(x.trim()));
  if ((vm !== "svm" && vm !== "tvm") || need === undefined || disabled.includes(input.chainId)) return { ok: false, copy: COPY.dripEmpty, status: 409 };
  if (isNative({ address: input.token })) return { ok: false, copy: COPY.gasHeld, status: 409 };
  const native = NON_EVM_NATIVE[input.chainId];
  const token = NON_EVM_TOKENS.find((t) => t.chainId === input.chainId && t.address === input.token);
  const [held, price, nativePrice] = await Promise.all([
    vmBalances(vm, input.user).catch(() => null),
    tokenUsd(input.chainId, input.token).catch(() => null),
    tokenUsd(input.chainId, native).catch(() => null),
  ]);
  if (!held || !token || price === null) return { ok: false, copy: COPY.dripEmpty, status: 409 };
  const usd = Number(formatUnits(BigInt(held[input.token] ?? "0"), token.decimals)) * price;
  const min = DRIP.minReasonUsdByChain[input.chainId] ?? DRIP.minReasonUsd;
  if (usd < min) return { ok: false, copy: COPY.coverMin(min), status: 409 };
  const have = BigInt(held[native] ?? "0");
  if (have >= need) return { ok: false, copy: COPY.gasHeld, status: 409 };
  const amount = need - have;
  const decimals = vm === "svm" ? 9 : 6;
  if (nativePrice !== null && Number(formatUnits(amount, decimals)) * nativePrice > (DRIP.maxUsd[input.chainId] ?? 0)) return { ok: false, copy: COPY.dripEmpty, status: 409 };
  // The wallet keeps enough for its own send.
  const wallet = vm === "svm" ? await solanaDripAddress().catch(() => null) : tronDripAddress();
  const mine = wallet ? await vmBalances(vm, wallet).then((b) => BigInt(b[native] ?? "0")).catch(() => 0n) : 0n;
  if (mine < amount * 2n) return { ok: false, copy: COPY.dripEmpty, status: 409 };
  const limited = await limits(input.user, input.chainId, input.ip);
  return limited ?? { ok: true, chainId: input.chainId, amountWei: amount, reason: `holds $${usd.toFixed(2)} of ${token.symbol} on ${chainById(input.chainId).name}` };
}

/**
 * The lane's release (burn) on BNB Chain or Ethereum: Relay filled this transfer and the fill delivered $2+ of WQIE
 * to the person's own address there. A transfer the watcher marked "partial" (filled, then quiet for 30 min) still
 * qualifies: its WQIE is waiting for exactly this signature (bug B4).
 */
export async function evaluateBurnDrip(t: TransferRow, ip: string): Promise<DripVerdict> {
  const lane = t.lane as LaneId;
  const chainId = LANE_INFO[lane].chainId;
  if ((t.state !== "filled" && t.state !== "partial") || !t.wqieArrived) return { ok: false, copy: COPY.coverAfterFill, status: 409 };
  const qiePrice = await prices(["coingecko:qie"]).then((p) => p["coingecko:qie"] ?? null);
  const arrivedUsd = qiePrice === null ? null : Number(formatUnits(BigInt(t.wqieArrived), 18)) * qiePrice;
  if (arrivedUsd === null || arrivedUsd < DRIP.minReasonUsd) return { ok: false, copy: COPY.coverMin(DRIP.minReasonUsd), status: 409 };
  const { wei } = await gasNeed(chainId, LANE_INFO[lane].burnGas);
  const gate = await coverGate({ user: t.userAddress as Address, chainId, need: wei, ip });
  return gate.ok ? { ...gate, reason: `fill ${t.fillTx} delivered ${formatUnits(BigInt(t.wqieArrived), 18)} WQIE` } : gate;
}

/**
 * A plan's Relay leg after a bridge step (QIE → WQIE on BNB Chain → anything): the bridge leg landed and the Relay
 * leg is next, on a transfer worth $2+.
 */
export async function evaluatePlanDrip(t: TransferRow, ip: string): Promise<DripVerdict> {
  const legs = t.legs ?? [];
  const next = legs.find((l) => legState(l) !== "landed");
  const bridgeLanded = legs.some((l) => l.kind === "bridge" && legState(l) === "landed");
  if (!next || next.kind !== "relay" || !bridgeLanded) return { ok: false, copy: COPY.coverAfterBridge, status: 409 };
  const valueUsd = t.fromUsd === null ? null : Number(t.fromUsd);
  if (valueUsd === null || valueUsd < DRIP.minReasonUsd) return { ok: false, copy: COPY.coverMin(DRIP.minReasonUsd), status: 409 };
  const { wei } = await gasNeed(next.chainId, GAS.relaySource);
  const gate = await coverGate({ user: t.userAddress as Address, chainId: next.chainId, need: wei, ip });
  return gate.ok ? { ...gate, reason: `plan ${t.id}: bridge leg landed, Relay leg next on ${chainById(next.chainId).name}` } : gate;
}

/**
 * Gas before a step the person signs (a source chain, or any step on QIE): they hold $2+ of the token that step
 * spends, on that chain, and too little of the chain's own coin. `dry` answers the card before Start without sending.
 */
export async function evaluateStepDrip(input: { user: Address; chainId: number; token: string; units: bigint; ip: string | null }): Promise<DripVerdict> {
  if (isNative({ address: input.token })) return { ok: false, copy: COPY.gasHeld, status: 409 };
  const held = await holdingUsd(input.chainId, input.token, input.user);
  if (held === null || held < DRIP.minReasonUsd) return { ok: false, copy: COPY.coverMin(DRIP.minReasonUsd), status: 409 };
  const { wei } = await gasNeed(input.chainId, input.units);
  const gate = await coverGate({ user: input.user, chainId: input.chainId, need: wei, ip: input.ip });
  return gate.ok ? { ...gate, reason: `holds $${held.toFixed(2)} of ${input.token} on ${chainById(input.chainId).name}` } : gate;
}

/** The ledger key for a cover that comes before any transfer: one per address, chain and day (the unique index). */
export function stepCoverKey(user: string, chainId: number): string {
  return `cover:${user.toLowerCase()}:${chainId}:${new Date().toISOString().slice(0, 10)}`;
}
