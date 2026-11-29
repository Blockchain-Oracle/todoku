import "server-only";

import { type Address, formatEther, formatUnits } from "viem";

import { COPY } from "@/config/copy";
import { GAS, isGaslessUsdc } from "@/config/gas";
import { QIE_CHAIN_ID } from "@/config/qie";
import { chainById } from "@/engine/chains";
import type { Condition, GasLine } from "@/engine/graph";
import { isNative, NATIVE, QIE_FAMILY, type Token } from "@/engine/tokens";
import { vmOf } from "@/engine/vm";
import { publicClient } from "@/server/chain/clients";
import { coverGate, evaluateStepDrip, gasNeed } from "@/server/drip/policy";
import { feeText, maxText } from "@/engine/amounts";

/**
 * Gas on every chain a route signs on (Hashi's lesson, revamp spine 2): for each chain, in signing order, whether the
 * person holds the fee, the input keeps it back, Relay pays it (gasless USDC, or a top-up with the fill), Todoku's fee
 * cover sends it, or nothing does. "Nothing does" becomes a refusal with the fix, before Review is enabled.
 */

/** One signature (or transaction) the person makes, as the gas planner sees it. */
export interface SignStep {
  chainId: number;
  units: bigint;
  /** The person's own input on this chain is its native coin (this amount): the fee must fit beside it. */
  nativeIn?: bigint;
  /**
   * The quote already kept this step's fee back from a native amount (one that arrives with the route, or the
   * person's own input to QIE's bridge, which locks the amount less its reserve): nothing more to check.
   */
  arrives?: boolean;
  /** Relay pays this step's gas (a permit signature, or a top-up delivered with the fill). */
  covered?: "gasless" | "relay";
  /** The token this step spends there (the fee cover's proof: $2+ of it held). Unset for a step later in the route. */
  spends?: string;
  /** A step after an earlier leg lands (the cover's proof comes then): only the gate is asked now. */
  later?: boolean;
}

export interface GasPlan {
  lines: GasLine[];
  conditions: Condition[];
}

function nativeOf(chainId: number): Token {
  if (chainId === QIE_CHAIN_ID) return QIE_FAMILY[0];
  const chain = chainById(chainId);
  return { chainId, address: NATIVE, symbol: chain.native.symbol, name: chain.native.name, decimals: chain.native.decimals, logo: chain.logo };
}

/** The tap that gets gas: bring QIE in (on QIE), or bring the chain's own coin out of QIE (elsewhere). */
function gasFix(chainId: number): Condition["fix"] {
  if (chainId === QIE_CHAIN_ID) return { kind: "pair", label: COPY.bringQie, from: null, to: QIE_FAMILY[0] };
  const native = nativeOf(chainId);
  return { kind: "pair", label: COPY.getGas(native.symbol, chainById(chainId).name), from: QIE_FAMILY[0], to: native };
}

/** Merge steps on the same chain (their gas adds up), keeping the order the person signs in. */
function byChain(steps: SignStep[]): SignStep[] {
  const out: SignStep[] = [];
  for (const s of steps) {
    const prev = out.find((o) => o.chainId === s.chainId);
    if (!prev) out.push({ ...s });
    else {
      prev.units += s.units;
      prev.nativeIn = prev.nativeIn ?? s.nativeIn;
      prev.arrives = prev.arrives || s.arrives;
      prev.covered = prev.covered && s.covered === prev.covered ? prev.covered : undefined;
      prev.spends = prev.spends ?? s.spends;
      prev.later = prev.later && s.later;
    }
  }
  return out;
}

export async function gasPlan(steps: SignStep[], ctx: { user?: Address; ip: string | null }): Promise<GasPlan> {
  const lines: GasLine[] = [];
  const conditions: Condition[] = [];
  for (const step of byChain(steps)) {
    const chain = chainById(step.chainId);
    // Solana, Tron and TON: the fee is read from that wallet at signing (and covered there, R4 fee cover).
    if (vmOf(step.chainId) !== "evm") {
      lines.push({ chainId: step.chainId, symbol: chain.native.symbol, how: step.nativeIn !== undefined ? "keeps" : "held", need: "0", usd: null, have: null });
      continue;
    }
    const { wei: need, price } = await gasNeed(step.chainId, step.units);
    const line: GasLine = { chainId: step.chainId, symbol: chain.native.symbol, how: "held", need: need.toString(), usd: price === null ? null : Number(formatEther(need)) * price, have: null };
    lines.push(line);
    if (step.covered) {
      line.how = step.covered;
      continue;
    }
    if (step.arrives) {
      line.how = "keeps";
      continue;
    }
    if (!ctx.user) continue; // no wallet yet: the fee is shown, not judged
    const have = await publicClient(step.chainId).getBalance({ address: ctx.user }).catch(() => null);
    line.have = have === null ? null : have.toString();
    if (have === null) continue; // unread is never zero: the runner checks again before signing
    if (step.nativeIn !== undefined) {
      line.how = "keeps";
      if (have < step.nativeIn + need) {
        const fits = have > need ? have - need : 0n;
        const amount = fits > 0n ? maxText(fits) : null;
        conditions.push({
          id: "gas-short",
          copy: COPY.noSourceGas(feeText(need), chain.native.symbol, chain.name),
          blocks: true,
          fix: amount ? { kind: "amount", label: `Use ${amount} ${chain.native.symbol}`, amount } : gasFix(step.chainId),
        });
      }
      continue;
    }
    if (have >= need) continue;
    const verdict = step.later
      ? await coverGate({ user: ctx.user, chainId: step.chainId, need, ip: ctx.ip }).catch(() => null)
      : step.spends
        ? await evaluateStepDrip({ user: ctx.user, chainId: step.chainId, token: step.spends, units: step.units, ip: ctx.ip }).catch(() => null)
        : null;
    if (verdict?.ok) {
      line.how = "cover";
      continue;
    }
    line.how = "short";
    conditions.push({ id: "gas-short", copy: COPY.noSourceGas(feeText(need), chain.native.symbol, chain.name), blocks: true, fix: gasFix(step.chainId) });
  }
  return { lines, conditions };
}

/**
 * Gasless USDC (Relay's permit): asked for when the person holds USDC on a chain that supports it and too little of
 * that chain's coin for approve + deposit. Unknown balances don't switch it on (the normal route stays).
 */
export async function wantsPermit(from: Token, user: Address | undefined): Promise<boolean> {
  if (!user || !isGaslessUsdc(from.chainId, from.address)) return false;
  const [have, { wei: need }] = await Promise.all([publicClient(from.chainId).getBalance({ address: user }).catch(() => null), gasNeed(from.chainId, GAS.relaySource)]);
  return have !== null && have < need;
}

/** The first signature on the source chain, as the gas planner sees it. */
export function sourceStep(from: Token, amount: bigint, steps: { kind: string }[]): SignStep {
  const native = isNative(from);
  return {
    chainId: from.chainId,
    units: native ? GAS.relayNative : GAS.relaySource,
    nativeIn: native ? amount : undefined,
    covered: steps.length > 0 && steps.every((s) => s.kind === "signature") ? "gasless" : undefined,
    spends: native ? undefined : from.address,
  };
}

export const sizeOf = (from: Token, amount: bigint) => ({ amount: Number(formatUnits(amount, from.decimals)), decimals: from.decimals, symbol: from.symbol });
