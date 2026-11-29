"use client";

import { type Address, erc20Abi, formatUnits, type Hash, parseAbi, parseEther } from "viem";
import { sendTransaction, writeContract } from "wagmi/actions";

import { QIE_CHAIN_ID, QIE_CONTRACTS } from "@/config/qie";
import { chainById, findChain } from "@/engine/chains";
import { qieBridgeV1Abi } from "@/engine/lanes";
import { type BridgeAction, ETH_USDT, type PlanLeg, qusdcBridgeAbi, qusdVaultAbi, stableBridgeAbi, WUSDC_QIE } from "@/engine/pairs";
import type { RouterStep } from "@/engine/routers/types";
import { isNative, type Token } from "@/engine/tokens";
import { readClient } from "@/features/balances/clients";
import { wagmiConfig } from "@/features/wallets/config";
import { formatAmount } from "@/lib/format";

import { api, type ServerTransfer } from "./api";
import type { StepView } from "./use-runner";

/**
 * Runs a "plan" route (every QIE bridge route except anything → native QIE): each leg is the user's own signature,
 * then a wait for what lands at the same address on the other chain, read from the chain itself. Every tx is reported
 * to the server, which checks it on chain before storing it, so Activity and /t/<id> show it from any browser.
 */

const POLL_MS = 4_000;
const QIE_RESERVE = parseEther("0.01");
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const wqieAbi = parseAbi(["function withdraw(uint256 amount)", "function deposit() payable"]);
const VAULT = QIE_CONTRACTS.qusdVault;

export const amountText = (raw: bigint, t: Pick<Token, "decimals">) => formatAmount(Number(formatUnits(raw, t.decimals)));
const chainName = (id: number) => findChain(id)?.name ?? "";

/** The steps a plan shows, in plain words: what you sign, then what lands where. */
export function planSteps(legs: PlanLeg[]): StepView[] {
  return legs.flatMap((leg, i): StepView[] => {
    if (leg.kind === "relay")
      return [
        { id: `${i}-sign`, label: `Swap ${leg.from.symbol} to ${leg.to.symbol}`, chainId: leg.from.chainId, who: "you", state: "preview", note: `Relay, on ${chainName(leg.from.chainId)}` },
        { id: `${i}-land`, label: `${leg.to.symbol} lands on ${chainName(leg.to.chainId)}`, chainId: leg.to.chainId, who: "wait", state: "preview", etaSeconds: 30, etaBy: "Relay" },
      ];
    if (leg.kind === "bridge") {
      const a = leg.action;
      const verb = a.id.includes("lock") ? "Lock" : "Send";
      return [
        { id: `${i}-sign`, label: `${verb} ${a.give.symbol} through QIE's bridge`, chainId: a.chainId, who: "you", state: "preview", note: a.approve ? `Two signatures on ${chainName(a.chainId)}` : `On ${chainName(a.chainId)}` },
        { id: `${i}-land`, label: `${a.get.symbol} lands on ${chainName(a.get.chainId)}`, chainId: a.get.chainId, who: "wait", state: "preview", etaSeconds: a.medianSeconds },
      ];
    }
    if (leg.kind === "unwrap") return [{ id: `${i}-sign`, label: "Unwrap WQIE into QIE", chainId: QIE_CHAIN_ID, who: "you", state: "preview" }];
    if (leg.kind === "wrap") return [{ id: `${i}-sign`, label: "Wrap QIE into WQIE", chainId: QIE_CHAIN_ID, who: "you", state: "preview", note: "WQIE's own contract, 1:1" }];
    if (leg.kind === "dex")
      return [{ id: `${i}-sign`, label: `Swap ${leg.from.symbol} for ${leg.to.symbol}`, chainId: QIE_CHAIN_ID, who: "you", state: "preview", note: isNative(leg.from) ? "QIEDEX, on QIE" : "QIEDEX, on QIE · two signatures" }];
    if (leg.kind === "qusdc-mint") return [{ id: `${i}-sign`, label: "Turn WUSDC into QUSDC", chainId: QIE_CHAIN_ID, who: "you", state: "preview", note: "QIE's vault, 1:1 · two signatures" }];
    return [{ id: `${i}-sign`, label: "Turn QUSDC into WUSDC", chainId: QIE_CHAIN_ID, who: "you", state: "preview", note: "QIE's vault, 1:1" }];
  });
}

/** The server's record of each leg (ids "leg-<i>"), where the user signs it. */
export function legRecords(legs: PlanLeg[]) {
  return legs.map((leg, i) => ({
    id: `leg-${i}`,
    kind: leg.kind,
    chainId: leg.kind === "relay" ? leg.from.chainId : leg.kind === "bridge" ? leg.action.chainId : QIE_CHAIN_ID,
    label: planSteps([leg])[0].label,
  }));
}

async function balanceOf(t: Token, user: Address): Promise<bigint> {
  const client = readClient(t.chainId);
  return isNative(t) ? client.getBalance({ address: user }) : client.readContract({ address: t.address as Address, abi: erc20Abi, functionName: "balanceOf", args: [user] });
}

/** Wait until `t` at the user's address has grown by `expect` (a little less is fine: fees and rounding). */
async function waitArrival(t: Token, user: Address, before: bigint, expect: bigint): Promise<bigint> {
  const floor = before + (expect * 97n) / 100n;
  for (;;) {
    const now = await balanceOf(t, user).catch(() => null);
    if (now !== null && now >= floor && now > before) return now - before;
    await sleep(POLL_MS);
  }
}

async function relayStatus(requestId: string): Promise<"success" | "refund" | "failure" | "pending"> {
  const response = await fetch(`https://api.relay.link/intents/status/v3?requestId=${requestId}`, { cache: "no-store" }).catch(() => null);
  if (!response?.ok) return "pending";
  const s = ((await response.json()) as { status?: string }).status;
  return s === "success" ? "success" : s === "refund" ? "refund" : s === "failure" ? "failure" : "pending";
}

export interface PlanHooks {
  user: Address;
  wallet: string;
  patch: (id: string, next: Partial<StepView>) => void;
  ensureChain: (chainId: number) => Promise<void>;
  setTransfer: (t: ServerTransfer) => void;
  slippageBps: number | null;
}

export interface PlanRun {
  id: string;
  from: Token;
  to: Token;
  amount: bigint;
  legs: PlanLeg[];
  /** The first Relay leg's steps, quoted with the route (a fresh start). */
  firstSteps: RouterStep[] | null;
  requestId: string | null;
  fromUsd: number | null;
  quotedOut: bigint;
  minOut: bigint;
  /** Resuming: the server's record (legs already done are skipped). */
  record: ServerTransfer | null;
}

/** Throws with the step it stopped at in `step` (for the "failed" badge and Try again). */
export class PlanError extends Error {
  constructor(
    message: string,
    readonly step: string,
    readonly cause?: unknown,
  ) {
    super(message);
  }
}

export async function runPlan(run: PlanRun, h: PlanHooks): Promise<{ arrived: bigint }> {
  let record = run.record;
  let carry = run.amount;
  // Resume: skip legs the server holds as done, carrying what arrived after the last one.
  const doneIdx = new Set((record?.legs ?? []).filter((l) => l.state === "done").map((l) => Number(l.id.split("-")[1])));
  for (const l of record?.legs ?? []) if (l.state === "done" && l.arrived) carry = BigInt(l.arrived);

  const report = async (i: number, tx: Hash | null, arrived?: bigint, final?: boolean) => {
    if (!record) {
      record = await api.create({
        id: run.id,
        user: h.user,
        from: { chainId: run.from.chainId, token: run.from.address, symbol: run.from.symbol, decimals: run.from.decimals, amount: run.amount.toString(), usd: run.fromUsd },
        router: "relay",
        lane: run.legs.some((l) => l.kind === "bridge" && (l.action.chainId === 1 || l.action.get.chainId === 1)) ? "eth" : "bsc",
        requestId: run.requestId,
        quotedQie: run.quotedOut.toString(),
        minQie: run.minOut.toString(),
        sourceTx: tx,
        kind: "plan",
        to: { chainId: run.to.chainId, token: run.to.address, symbol: run.to.symbol, decimals: run.to.decimals },
        legs: legRecords(run.legs),
      });
      h.setTransfer(record);
      if (arrived === undefined && !final) return;
    }
    record = await api.reportLeg(run.id, `leg-${i}`, tx, arrived?.toString(), final);
    h.setTransfer(record);
  };

  for (let i = 0; i < run.legs.length; i++) {
    const leg = run.legs[i];
    const last = i === run.legs.length - 1;
    const sign = `${i}-sign`;
    const land = `${i}-land`;
    if (doneIdx.has(i)) {
      h.patch(sign, { state: "done", tx: record?.legs?.[i]?.tx ?? undefined });
      h.patch(land, { state: "done" });
      continue;
    }
    let step = sign;
    try {
      if (leg.kind === "relay") {
        // A Relay leg after a bridge step is priced again with what actually arrived.
        let steps = i === 0 ? run.firstSteps : null;
        let requestId = i === 0 ? run.requestId : null;
        if (!steps) {
          const keep = isNative(leg.from) ? (await readClient(leg.from.chainId).getGasPrice()) * 400_000n : 0n;
          const quote = await api.relayQuote({ from: leg.from, to: leg.to, amount: (carry > keep ? carry - keep : 0n).toString(), user: h.user, slippageBps: h.slippageBps });
          steps = quote.steps;
          requestId = quote.requestId;
          // Gas for the swap on the far chain: what the user holds, or the fee cover (proved by the bridge leg).
          if (!isNative(leg.from)) await coverGas(leg.from.chainId, run.id, h, sign);
        }
        const before = await balanceOf(leg.to, h.user);
        h.patch(sign, { state: "active", startedAt: Date.now() });
        let lastTx: Hash | null = null;
        for (const [n, s] of steps.entries()) {
          if (!s.tx) continue;
          h.patch(sign, { state: "active", note: steps.length > 1 ? `Signature ${n + 1} of ${steps.length}` : undefined, startedAt: Date.now() });
          await h.ensureChain(s.chainId);
          const hash = await sendTransaction(wagmiConfig, { to: s.tx.to, data: s.tx.data, value: BigInt(s.tx.value || "0"), chainId: s.chainId });
          h.patch(sign, { state: "progress", tx: hash, startedAt: Date.now(), etaSeconds: 8 });
          await readClient(s.chainId).waitForTransactionReceipt({ hash });
          lastTx = hash;
        }
        h.patch(sign, { state: "done", note: undefined });
        await report(i, lastTx);
        step = land;
        h.patch(land, { state: "progress", startedAt: Date.now() });
        if (requestId) {
          for (;;) {
            const s = await relayStatus(requestId);
            if (s === "success") break;
            if (s === "refund" || s === "failure") throw new Error(`Relay ${s === "refund" ? "refunded you" : "couldn't fill this"} on ${chainName(leg.from.chainId)}`);
            await sleep(POLL_MS);
          }
        }
        carry = await waitArrival(leg.to, h.user, before, 1n);
        h.patch(land, { state: "done", note: `${amountText(carry, leg.to)} ${leg.to.symbol} arrived` });
        await report(i, lastTx, carry, last);
        continue;
      }

      if (leg.kind === "bridge") {
        const a = leg.action;
        const client = readClient(a.chainId);
        // What goes in: everything this transfer brought, less gas when it's the chain's own coin.
        let give = carry;
        if (isNative(a.give)) {
          const balance = await client.getBalance({ address: h.user });
          const keep = a.chainId === QIE_CHAIN_ID ? QIE_RESERVE : (await client.getGasPrice()) * a.gas * 2n;
          if (i > 0 || give > balance - keep) give = balance - keep < give ? balance - keep : give;
        } else {
          const held = await balanceOf(a.give, h.user);
          if (held < give) give = held;
        }
        if (give <= 0n) throw new Error(`No ${a.give.symbol} from this transfer is in your wallet on ${chainName(a.chainId)}`);
        const before = await balanceOf(a.get, h.user);
        await h.ensureChain(a.chainId);
        h.patch(sign, { state: "active", label: `${a.id.includes("lock") ? "Lock" : "Send"} ${amountText(give, a.give)} ${a.give.symbol} through QIE's bridge`, startedAt: Date.now() });
        const tx = await bridgeCall(a, give, h.user, (note) => h.patch(sign, { note }));
        h.patch(sign, { state: "progress", tx, startedAt: Date.now(), etaSeconds: 10 });
        await client.waitForTransactionReceipt({ hash: tx });
        h.patch(sign, { state: "done", note: undefined });
        await report(i, tx);
        step = land;
        h.patch(land, { state: "progress", startedAt: Date.now() });
        const expect = give - (give * BigInt(a.feeBps)) / 10_000n;
        carry = await waitArrival(a.get, h.user, before, expect);
        h.patch(land, { state: "done", note: `${amountText(carry, a.get)} ${a.get.symbol} arrived` });
        await report(i, tx, carry, last);
        continue;
      }

      if (leg.kind === "dex") {
        // QIEDEX builds the swap (and the approval when the token sold needs one); the user signs both on QIE.
        await h.ensureChain(QIE_CHAIN_ID);
        const qie = readClient(QIE_CHAIN_ID);
        const give = isNative(leg.from) ? carry : (await balanceOf(leg.from, h.user)) < carry ? await balanceOf(leg.from, h.user) : carry;
        h.patch(sign, { state: "active", startedAt: Date.now() });
        const build = await api.dexSwap({ tokenIn: leg.from.address, tokenOut: leg.to.address, amount: give.toString(), user: h.user, slippageBps: h.slippageBps ?? 100 });
        if (build.approval) {
          h.patch(sign, { note: "Allow QIEDEX to use it first (signature 1 of 2)" });
          const approval = await sendTransaction(wagmiConfig, { to: build.approval.to as Address, data: build.approval.data as `0x${string}`, value: 0n, chainId: QIE_CHAIN_ID });
          await qie.waitForTransactionReceipt({ hash: approval });
          h.patch(sign, { note: "Now the swap (signature 2 of 2)" });
        }
        const before = await balanceOf(leg.to, h.user);
        const tx = await sendTransaction(wagmiConfig, { to: build.tx.to as Address, data: build.tx.data as `0x${string}`, value: BigInt(build.tx.value || "0"), chainId: QIE_CHAIN_ID });
        h.patch(sign, { state: "progress", tx, startedAt: Date.now(), etaSeconds: 6 });
        const receipt = await qie.waitForTransactionReceipt({ hash: tx });
        if (receipt.status !== "success") throw new Error("The swap didn't go through on QIE. Nothing left your wallet but the network fee.");
        const after = await balanceOf(leg.to, h.user);
        carry = after > before ? after - before : 0n;
        h.patch(sign, { state: "done", note: `${amountText(carry, leg.to)} ${leg.to.symbol} arrived` });
        await report(i, tx, carry, last);
        continue;
      }

      // Single signatures on QIE: wrap QIE, unwrap WQIE, or QUSDC in and out of QIE's vault.
      await h.ensureChain(QIE_CHAIN_ID);
      const qie = readClient(QIE_CHAIN_ID);
      h.patch(sign, { state: "active", startedAt: Date.now() });
      let tx: Hash;
      if (leg.kind === "unwrap") {
        tx = await writeContract(wagmiConfig, { address: QIE_CONTRACTS.wqie, abi: wqieAbi, functionName: "withdraw", args: [carry], chainId: QIE_CHAIN_ID });
      } else if (leg.kind === "wrap") {
        tx = await writeContract(wagmiConfig, { address: QIE_CONTRACTS.wqie, abi: wqieAbi, functionName: "deposit", value: carry, chainId: QIE_CHAIN_ID });
      } else if (leg.kind === "qusdc-mint") {
        await approveIfNeeded(WUSDC_QIE, VAULT, carry, h.user, QIE_CHAIN_ID, (note) => h.patch(sign, { note }));
        tx = await writeContract(wagmiConfig, { address: VAULT, abi: qusdVaultAbi, functionName: "depositAndMint", args: [carry], chainId: QIE_CHAIN_ID });
      } else {
        tx = await writeContract(wagmiConfig, { address: VAULT, abi: qusdVaultAbi, functionName: "burnAndWithdraw", args: [carry], chainId: QIE_CHAIN_ID });
      }
      h.patch(sign, { state: "progress", tx, startedAt: Date.now(), etaSeconds: 8 });
      await qie.waitForTransactionReceipt({ hash: tx });
      h.patch(sign, { state: "done", note: undefined });
      await report(i, tx, carry, last);
    } catch (e) {
      throw new PlanError(e instanceof Error ? e.message : String(e), step, e);
    }
  }
  return { arrived: carry };
}

async function approveIfNeeded(token: string, spender: string, amount: bigint, user: Address, chainId: number, note: (n: string) => void): Promise<void> {
  const client = readClient(chainId);
  const allowance = await client.readContract({ address: token as Address, abi: erc20Abi, functionName: "allowance", args: [user, spender as Address] });
  if (allowance >= amount) return;
  // USDT on Ethereum refuses a new allowance over a non-zero one: reset it first.
  if (allowance > 0n && token.toLowerCase() === ETH_USDT.toLowerCase()) {
    note("Reset the old USDT allowance first");
    const reset = await writeContract(wagmiConfig, { address: token as Address, abi: erc20Abi, functionName: "approve", args: [spender as Address, 0n], chainId });
    await client.waitForTransactionReceipt({ hash: reset });
  }
  note("Allow it first (signature 1 of 2)");
  const hash = await writeContract(wagmiConfig, { address: token as Address, abi: erc20Abi, functionName: "approve", args: [spender as Address, amount], chainId });
  await client.waitForTransactionReceipt({ hash });
  note("Now the bridge step (signature 2 of 2)");
}

/** The user's own call into QIE's bridge for this action (01 §3, rows 2–4, 6, 8–12). */
async function bridgeCall(a: BridgeAction, amount: bigint, user: Address, note: (n: string) => void): Promise<Hash> {
  switch (a.id) {
    case "bsc-lock-bnb":
    case "eth-lock-eth":
    case "qie-lock-bsc":
      return writeContract(wagmiConfig, { address: a.contract, abi: qieBridgeV1Abi, functionName: "lock", value: amount, chainId: a.chainId });
    case "qie-burn-wbnb":
    case "qie-burn-weth":
      return writeContract(wagmiConfig, { address: a.contract, abi: qieBridgeV1Abi, functionName: "burn", args: [amount], chainId: a.chainId });
    case "eth-lock-stable":
      await approveIfNeeded(a.give.address, a.contract, amount, user, a.chainId, note);
      return writeContract(wagmiConfig, { address: a.contract, abi: stableBridgeAbi, functionName: "lock", args: [a.give.address as Address, amount], chainId: a.chainId });
    case "qie-burn-stable": {
      const nonce = await readClient(a.chainId).readContract({ address: a.contract, abi: stableBridgeAbi, functionName: "userNonces", args: [user] });
      return writeContract(wagmiConfig, { address: a.contract, abi: stableBridgeAbi, functionName: "burn", args: [a.give.address as Address, amount, nonce], chainId: a.chainId });
    }
    case "eth-lock-wusdc":
      await approveIfNeeded(a.give.address, a.contract, amount, user, a.chainId, note);
      return writeContract(wagmiConfig, { address: a.contract, abi: qusdcBridgeAbi, functionName: "lock", args: [amount], chainId: a.chainId });
    case "qie-burn-wusdc": {
      const nonce = await readClient(a.chainId).readContract({ address: a.contract, abi: qusdcBridgeAbi, functionName: "userNonces", args: [user] });
      return writeContract(wagmiConfig, { address: a.contract, abi: qusdcBridgeAbi, functionName: "burn", args: [amount, nonce], chainId: a.chainId });
    }
  }
}

/** Gas for a token swap on the far chain: the user's own, or the fee cover once the bridge leg has landed. */
async function coverGas(chainId: number, transferId: string, h: PlanHooks, step: string): Promise<void> {
  const client = readClient(chainId);
  const need = (await client.getGasPrice()) * 200_000n;
  let balance = await client.getBalance({ address: h.user });
  if (balance >= need) return;
  h.patch(step, { state: "progress", note: `Todoku covers the gas on ${chainName(chainId)}`, startedAt: Date.now(), etaSeconds: 15 });
  await api.drip(transferId);
  const until = Date.now() + 120_000;
  while (balance < need && Date.now() < until) {
    await sleep(3_000);
    balance = await client.getBalance({ address: h.user });
  }
  if (balance < need) throw new Error(`Needs a little ${chainById(chainId).native.symbol} on ${chainName(chainId)} for the swap's gas`);
}
