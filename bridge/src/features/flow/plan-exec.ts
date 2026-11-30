"use client";

import { type Address, erc20Abi, formatUnits, type Hash, parseAbi } from "viem";
import { sendTransaction, writeContract } from "wagmi/actions";

import { QUOTE } from "@/config/constants";
import { COPY } from "@/config/copy";
import { GAS, QIE_KEEP_WEI } from "@/config/gas";
import { QIE_CHAIN_ID, QIE_CONTRACTS } from "@/config/qie";
import { findChain } from "@/engine/chains";
import type { GasLine } from "@/engine/graph";
import { qieBridgeV1Abi } from "@/engine/lanes";
import { type BridgeAction, ETH_USDT, FAR, laneOfPlan, type PlanLeg, QIE_SIDE, qusdcBridgeAbi, qusdVaultAbi, stableBridgeAbi, WUSDC_QIE } from "@/engine/pairs";
import type { RouterStep } from "@/engine/routers/types";
import { isNative, type Token } from "@/engine/tokens";
import { vmOf } from "@/engine/vm";
import { readClient } from "@/features/balances/clients";
import { wagmiConfig } from "@/features/wallets/config";
import { formatAmount } from "@/lib/format";

import { ATOMIC_LEGS, legState } from "@/engine/legs";

import { api, type ServerTransfer } from "./api";
import { coverSteps } from "@/engine/cover";

import { coverNeed, ensureGas, ensureVmGas, gasNeeded } from "./gas";
import { depositSeen, permitDeposit, signAndPost } from "./relay-steps";
import { sendSolana, sendTon, sendTron, type SolanaWallet, type TronWallet } from "./vm-steps";
import type { StepView } from "./use-runner";

/**
 * Runs a "plan" route (every QIE bridge route except anything → native QIE): each leg is the user's own signature,
 * then a wait for what lands at the same address on the other chain, read from the chain itself. Every tx is reported
 * to the server, which checks it on chain before storing it, so Activity and /t/<id> show it from any browser.
 */

const POLL_MS = 4_000;
const QIE_RESERVE = QIE_KEEP_WEI;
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
    if (leg.kind === "send") return [{ id: `${i}-sign`, label: `Send the ${leg.token.symbol} to the recipient`, chainId: leg.token.chainId, who: "you", state: "preview", note: `On ${chainName(leg.token.chainId)}` }];
    return [{ id: `${i}-sign`, label: "Turn QUSDC into WUSDC", chainId: QIE_CHAIN_ID, who: "you", state: "preview", note: "QIE's vault, 1:1" }];
  });
}

/** The server's record of each leg (ids "leg-<i>"), where the user signs it. */
export function legRecords(legs: PlanLeg[]) {
  return legs.map((leg, i) => ({
    id: `leg-${i}`,
    kind: leg.kind,
    chainId: leg.kind === "relay" ? leg.from.chainId : leg.kind === "bridge" ? leg.action.chainId : leg.kind === "send" ? leg.token.chainId : QIE_CHAIN_ID,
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
  /** The other wallets a Solana or Tron first leg signs with (TON goes through TON Connect). */
  solanaWallet?: SolanaWallet;
  tronWallet?: TronWallet;
}

export interface PlanRun {
  id: string;
  from: Token;
  to: Token;
  amount: bigint;
  legs: PlanLeg[];
  /** The first Relay leg's steps, quoted with the route (a fresh start), and when they were quoted. */
  firstSteps: RouterStep[] | null;
  quotedAt: number;
  requestId: string | null;
  fromUsd: number | null;
  quotedOut: bigint;
  minOut: bigint;
  /** Resuming: the server's record (legs already done are skipped). */
  record: ServerTransfer | null;
  /** How the route said each chain's fee is paid (null when resumed: read again at each step). */
  gas: GasLine[] | null;
  /** Someone else gets what lands (a final Relay leg pays them, or a final send leg forwards it). */
  recipient: Address | null;
  /** The sending wallet when the first leg leaves Solana, Tron or TON. */
  origin?: string;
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

/** The token a leg lands, where (what its arrival is measured in). */
function landsIn(leg: PlanLeg): Token {
  switch (leg.kind) {
    case "relay":
    case "dex":
      return leg.to;
    case "bridge":
      return leg.action.get;
    case "unwrap":
      return QIE_SIDE[0];
    case "wrap":
      return QIE_SIDE[1];
    case "qusdc-mint":
      return QIE_SIDE[2];
    case "qusdc-redeem":
      return FAR.wusdc;
    case "send":
      return leg.token;
  }
}

/**
 * A leg's hash the moment the wallet returns it, kept in this browser until the server has it: a tab closed between
 * the wallet and the server never leads to sending the same leg twice.
 */
interface LegMemo {
  tx: Hash;
  before: string;
  expect: string;
  requestId: string | null;
}
const memoKey = (id: string, i: number) => `bridge:leg:${id}:${i}`;
function saveMemo(id: string, i: number, memo: LegMemo) {
  try {
    localStorage.setItem(memoKey(id, i), JSON.stringify(memo));
  } catch {
    // Private mode: the server copy still guards a resume once the receipt is in.
  }
}
function loadMemo(id: string, i: number): LegMemo | null {
  try {
    const raw = localStorage.getItem(memoKey(id, i));
    return raw ? (JSON.parse(raw) as LegMemo) : null;
  } catch {
    return null;
  }
}
function dropMemo(id: string, i: number) {
  try {
    localStorage.removeItem(memoKey(id, i));
  } catch {
    // nothing to clear
  }
}

const lesser = (a: bigint, b: bigint) => (a < b ? a : b);

/**
 * Runs a plan's legs in order. Each leg moves pending → sent (the user's tx, confirmed, reported with what it should
 * bring) → landed (what arrived, measured on chain as the target's balance minus what it held before). A resumed
 * transfer never re-sends a sent leg: it waits for that leg to land. Every leg spends only what this transfer brought,
 * capped by what the wallet really holds.
 */
export async function runPlan(run: PlanRun, h: PlanHooks): Promise<{ arrived: bigint }> {
  let record = run.record;
  let carry = run.amount;
  const target = (t: Token) => ({ chainId: t.chainId, token: t.address, decimals: t.decimals });

  const create = async (tx: Hash) => {
    record = await api.create({
      id: run.id,
      user: h.user,
      from: { chainId: run.from.chainId, token: run.from.address, symbol: run.from.symbol, decimals: run.from.decimals, amount: run.amount.toString(), usd: run.fromUsd },
      router: "relay",
      lane: laneOfPlan(run.legs),
      requestId: run.requestId,
      quotedQie: run.quotedOut.toString(),
      minQie: run.minOut.toString(),
      sourceTx: tx,
      kind: "plan",
      to: { chainId: run.to.chainId, token: run.to.address, symbol: run.to.symbol, decimals: run.to.decimals },
      legs: legRecords(run.legs),
      recipient: run.recipient,
    });
    h.setTransfer(record);
  };
  const report = async (i: number, body: Parameters<typeof api.reportLeg>[2]) => {
    if (!record && body.tx) await create(body.tx as Hash);
    record = await api.reportLeg(run.id, `leg-${i}`, body);
    h.setTransfer(record);
  };

  /**
   * Gas right before a step that spends a token (never a native input: that one keeps its fee back). Proved by the
   * token the step spends; Todoku's fee cover sends the chain's coin when the person holds too little.
   */
  const gasFor = async (chainId: number, token: string, sign: string) => {
    const steps = coverSteps(run.legs, chainId);
    if (!steps.length) return;
    const need = await coverNeed(chainId, steps);
    const got = await ensureGas({
      chainId,
      user: h.user,
      need,
      ask: () => api.cover({ steps, chainId, user: h.user, token }),
      onCover: () => h.patch(sign, { state: "progress", note: COPY.gasCover, startedAt: Date.now(), etaSeconds: 15 }),
    });
    if (got === "covered") h.patch(sign, { note: undefined });
  };

  for (let i = 0; i < run.legs.length; i++) {
    const leg = run.legs[i];
    const last = i === run.legs.length - 1;
    const sign = `${i}-sign`;
    const land = `${i}-land`;
    const lands = landsIn(leg);
    // Only an EVM chain's balance can be read from here. A Relay leg landing on Solana, Tron or TON counts what Relay
    // was quoted to deliver once Relay says it filled (the server's watcher does the same).
    const readable = vmOf(lands.chainId) === "evm";
    // Where this leg's arrival is measured: the recipient's address when this leg pays them, else the person's own.
    const owner: Address = (leg.kind === "relay" && leg.toRecipient) || leg.kind === "send" ? (run.recipient ?? h.user) : h.user;
    const rec = record?.legs?.[i];
    const state = rec ? legState(rec) : "pending";
    if (state === "landed") {
      h.patch(sign, { state: "done", tx: rec?.tx ?? undefined });
      h.patch(land, { state: "done" });
      if (rec?.arrived) carry = BigInt(rec.arrived);
      continue;
    }
    // What this leg already sent (the server's record, or this browser's note from before a closed tab).
    const memo = loadMemo(run.id, i);
    let tx: Hash | null = (rec?.tx as Hash | null | undefined) ?? memo?.tx ?? null;
    let before: bigint | null = rec?.before ? BigInt(rec.before) : memo ? BigInt(memo.before) : null;
    let expect: bigint = rec?.expect ? BigInt(rec.expect) : memo ? BigInt(memo.expect) : 1n;
    let requestId: string | null = rec?.requestId ?? memo?.requestId ?? (i === 0 ? run.requestId : null);
    let step = sign;
    try {
      if (!tx) {
        // ---- Send ----
        if (leg.kind === "relay") {
          // A Relay leg after a bridge step is priced again with what actually arrived, capped by the balance.
          // The route's own steps only while they're fresh; otherwise (a retry, a resume) price it again.
          let steps = i === 0 && Date.now() - run.quotedAt < QUOTE.freshMs ? run.firstSteps : null;
          if (!steps) {
            const held = await balanceOf(leg.from, h.user);
            const keep = isNative(leg.from) ? (await readClient(leg.from.chainId).getGasPrice()) * 400_000n : 0n;
            const spend = lesser(carry, held > keep ? held - keep : 0n);
            if (spend <= 0n) throw new Error(`No ${leg.from.symbol} from this transfer is in your wallet on ${chainName(leg.from.chainId)}`);
            const quote = await api.relayQuote({ from: leg.from, to: leg.to, amount: spend.toString(), user: h.user, origin: i === 0 ? run.origin : undefined, recipient: leg.toRecipient ? run.recipient : null, slippageBps: h.slippageBps });
            steps = quote.steps;
            requestId = quote.requestId;
            expect = quote.amountOut ? BigInt(quote.amountOut) : 1n;
          }
          if (!isNative(leg.from) && steps.some((st) => st.tx) && vmOf(leg.from.chainId) === "evm") {
            // A first leg spends what the person holds (the fee cover is proved by that holding); a later leg spends
            // what the bridge leg brought (proved by that leg). A gasless permit needs neither.
            if (i === 0) await gasFor(leg.from.chainId, leg.from.address, sign);
            else await coverGas(leg.from.chainId, run.id, h, sign);
          }
          if (!readable && expect <= 1n && last) expect = run.quotedOut;
          before = readable ? await balanceOf(lands, owner) : 0n;
          h.patch(sign, { state: "active", startedAt: Date.now() });
          // Solana, Tron or TON: that chain's wallet sends it; Relay's record of the deposit is this leg's tx.
          const vmSteps = steps.filter((st) => st.svm || st.tvm || st.ton);
          const vmLine = run.gas?.find((g) => g.chainId === leg.from.chainId);
          if (vmSteps.length && vmLine?.how === "cover" && run.origin) {
            await ensureVmGas({ chainId: leg.from.chainId, owner: run.origin, token: leg.from.address, need: BigInt(vmLine.need), onCover: () => h.patch(sign, { state: "progress", note: COPY.gasCover, startedAt: Date.now() }) });
          }
          for (const [n, st] of vmSteps.entries()) {
            if (!run.origin) throw new Error("Connect the wallet you're sending from");
            h.patch(sign, { state: "active", note: vmSteps.length > 1 ? `Signature ${n + 1} of ${vmSteps.length}` : undefined, startedAt: Date.now() });
            if (st.svm) {
              if (!h.solanaWallet) throw new Error("Connect your Solana wallet");
              await sendSolana(st, run.origin, h.solanaWallet);
            } else if (st.tvm) {
              if (!h.tronWallet) throw new Error("Connect your Tron wallet");
              await sendTron(st, run.origin, h.tronWallet);
            } else await sendTon(st);
            if (n === vmSteps.length - 1) {
              if (!requestId) throw new Error("Relay gave this leg no request to follow");
              h.patch(sign, { state: "progress", note: "Waiting for Relay to see it", startedAt: Date.now() });
              tx = (await depositSeen(requestId)) as Hash;
              saveMemo(run.id, i, { tx, before: before.toString(), expect: expect.toString(), requestId });
            }
          }
          const signSteps = steps.filter((st) => st.sign);
          const txSteps = steps.filter((st) => st.tx);
          for (const st of signSteps) {
            // Gasless USDC: one message, Relay moves the USDC and pays the gas.
            await h.ensureChain(st.chainId);
            h.patch(sign, { state: "active", note: COPY.gasless, startedAt: Date.now() });
            txSteps.push(...(await signAndPost(st, h.user)));
            if (!requestId) throw new Error("Relay gave this leg no request to follow");
            h.patch(sign, { state: "progress", note: "Relay is moving it", startedAt: Date.now() });
            if (!txSteps.length) {
              tx = await permitDeposit(requestId);
              saveMemo(run.id, i, { tx, before: before.toString(), expect: expect.toString(), requestId });
            }
          }
          for (const [n, st] of txSteps.entries()) {
            h.patch(sign, { state: "active", note: txSteps.length > 1 ? `Signature ${n + 1} of ${txSteps.length}` : undefined, startedAt: Date.now() });
            await h.ensureChain(st.chainId);
            const hash = await sendTransaction(wagmiConfig, { to: st.tx!.to, data: st.tx!.data, value: BigInt(st.tx!.value || "0"), chainId: st.chainId });
            if (n === txSteps.length - 1) saveMemo(run.id, i, { tx: hash, before: before.toString(), expect: expect.toString(), requestId });
            h.patch(sign, { state: "progress", tx: hash, startedAt: Date.now(), etaSeconds: 8 });
            await readClient(st.chainId).waitForTransactionReceipt({ hash });
            tx = hash;
          }
          if (!tx) throw new Error("Relay sent nothing to sign");
        } else if (leg.kind === "send") {
          // Forward what this transfer brought to the recipient (a native coin keeps this send's own fee back).
          const t = leg.token;
          if (!run.recipient) throw new Error("No recipient to send it to");
          if (!isNative(t)) await gasFor(t.chainId, t.address, sign);
          const held = await balanceOf(t, h.user);
          const keep = !isNative(t) ? 0n : t.chainId === QIE_CHAIN_ID ? QIE_RESERVE : (await gasNeeded(t.chainId, GAS.qie.send)) * 2n;
          const give = lesser(carry, held > keep ? held - keep : 0n);
          if (give <= 0n) throw new Error(`No ${t.symbol} from this transfer is in your wallet on ${chainName(t.chainId)}`);
          before = await balanceOf(t, run.recipient);
          expect = give;
          await h.ensureChain(t.chainId);
          h.patch(sign, { state: "active", label: `Send ${amountText(give, t)} ${t.symbol} to the recipient`, startedAt: Date.now() });
          const hash = isNative(t)
            ? await sendTransaction(wagmiConfig, { to: run.recipient, value: give, chainId: t.chainId })
            : await writeContract(wagmiConfig, { address: t.address as Address, abi: erc20Abi, functionName: "transfer", args: [run.recipient, give], chainId: t.chainId });
          saveMemo(run.id, i, { tx: hash, before: before.toString(), expect: expect.toString(), requestId: null });
          h.patch(sign, { state: "progress", tx: hash, startedAt: Date.now(), etaSeconds: 6 });
          const receipt = await readClient(t.chainId).waitForTransactionReceipt({ hash });
          if (receipt.status !== "success") {
            dropMemo(run.id, i);
            throw new Error(`The send didn't go through on ${chainName(t.chainId)}. The ${t.symbol} is still in your wallet.`);
          }
          tx = hash;
        } else if (leg.kind === "bridge") {
          const a = leg.action;
          const client = readClient(a.chainId);
          // What goes in: everything this transfer brought, capped by the balance, less gas when it's the chain's coin.
          let give = carry;
          if (isNative(a.give)) {
            const balance = await client.getBalance({ address: h.user });
            const keep = a.chainId === QIE_CHAIN_ID ? QIE_RESERVE : (await client.getGasPrice()) * a.gas * 2n;
            if (i > 0 || give > balance - keep) give = lesser(give, balance - keep);
          } else {
            give = lesser(give, await balanceOf(a.give, h.user));
          }
          if (give <= 0n) throw new Error(`No ${a.give.symbol} from this transfer is in your wallet on ${chainName(a.chainId)}`);
          if (!isNative(a.give)) await gasFor(a.chainId, a.give.address, sign);
          before = await balanceOf(lands, h.user);
          expect = give - (give * BigInt(a.feeBps)) / 10_000n;
          await h.ensureChain(a.chainId);
          h.patch(sign, { state: "active", label: `${a.id.includes("lock") ? "Lock" : "Send"} ${amountText(give, a.give)} ${a.give.symbol} through QIE's bridge`, startedAt: Date.now() });
          const hash = await bridgeCall(a, give, h.user, (note) => h.patch(sign, { note }));
          saveMemo(run.id, i, { tx: hash, before: before.toString(), expect: expect.toString(), requestId: null });
          h.patch(sign, { state: "progress", tx: hash, startedAt: Date.now(), etaSeconds: 10 });
          await client.waitForTransactionReceipt({ hash });
          tx = hash;
        } else {
          // One transaction on QIE: a QIEDEX swap, a wrap, an unwrap, or QUSDC in or out of QIE's vault. Any token in
          // needs a little QIE for the fee (bug B6: a QUSDC mint with no QIE used to strand the WUSDC).
          const spends = leg.kind === "dex" ? leg.from : leg.kind === "unwrap" ? QIE_SIDE[1] : leg.kind === "qusdc-mint" ? FAR.wusdc : leg.kind === "qusdc-redeem" ? QIE_SIDE[2] : null;
          if (spends && !isNative(spends)) await gasFor(QIE_CHAIN_ID, spends.address, sign);
          await h.ensureChain(QIE_CHAIN_ID);
          const qie = readClient(QIE_CHAIN_ID);
          h.patch(sign, { state: "active", startedAt: Date.now() });
          before = await balanceOf(lands, h.user);
          let hash: Hash;
          if (leg.kind === "dex") {
            const held = await balanceOf(leg.from, h.user);
            // Native QIE in keeps only this swap's own fee (the quote checked amount + fee fits), so what lands is shown.
            const keep = isNative(leg.from) ? await gasNeeded(QIE_CHAIN_ID, GAS.qie.dex) : 0n;
            const give = lesser(carry, held > keep ? held - keep : 0n);
            if (give <= 0n) throw new Error(`No ${leg.from.symbol} to swap in your wallet on QIE`);
            const build = await api.dexSwap({ tokenIn: leg.from.address, tokenOut: leg.to.address, amount: give.toString(), user: h.user, slippageBps: h.slippageBps ?? 100 });
            expect = BigInt(build.minAmountOut ?? "1");
            if (build.approval) {
              h.patch(sign, { note: "Allow QIEDEX to use it first (signature 1 of 2)" });
              const approval = await sendTransaction(wagmiConfig, { to: build.approval.to as Address, data: build.approval.data as `0x${string}`, value: 0n, chainId: QIE_CHAIN_ID });
              await qie.waitForTransactionReceipt({ hash: approval });
              h.patch(sign, { note: "Now the swap (signature 2 of 2)" });
            }
            hash = await sendTransaction(wagmiConfig, { to: build.tx.to as Address, data: build.tx.data as `0x${string}`, value: BigInt(build.tx.value || "0"), chainId: QIE_CHAIN_ID });
          } else if (leg.kind === "unwrap") {
            const give = lesser(carry, await balanceOf(QIE_SIDE[1], h.user));
            expect = give;
            hash = await writeContract(wagmiConfig, { address: QIE_CONTRACTS.wqie, abi: wqieAbi, functionName: "withdraw", args: [give], chainId: QIE_CHAIN_ID });
          } else if (leg.kind === "wrap") {
            const held = await balanceOf(QIE_SIDE[0], h.user);
            const keep = await gasNeeded(QIE_CHAIN_ID, GAS.qie.wrap);
            const give = lesser(carry, held > keep ? held - keep : 0n);
            if (give <= 0n) throw new Error("Not enough QIE to wrap after keeping a little for gas");
            expect = give;
            hash = await writeContract(wagmiConfig, { address: QIE_CONTRACTS.wqie, abi: wqieAbi, functionName: "deposit", value: give, chainId: QIE_CHAIN_ID });
          } else if (leg.kind === "qusdc-mint") {
            const give = lesser(carry, await balanceOf(FAR.wusdc, h.user));
            expect = give;
            await approveIfNeeded(WUSDC_QIE, VAULT, give, h.user, QIE_CHAIN_ID, (note) => h.patch(sign, { note }));
            hash = await writeContract(wagmiConfig, { address: VAULT, abi: qusdVaultAbi, functionName: "depositAndMint", args: [give], chainId: QIE_CHAIN_ID });
          } else {
            const give = lesser(carry, await balanceOf(QIE_SIDE[2], h.user));
            expect = give;
            hash = await writeContract(wagmiConfig, { address: VAULT, abi: qusdVaultAbi, functionName: "burnAndWithdraw", args: [give], chainId: QIE_CHAIN_ID });
          }
          saveMemo(run.id, i, { tx: hash, before: before.toString(), expect: expect.toString(), requestId: null });
          h.patch(sign, { state: "progress", tx: hash, startedAt: Date.now(), etaSeconds: 6 });
          const receipt = await qie.waitForTransactionReceipt({ hash });
          if (receipt.status !== "success") {
            dropMemo(run.id, i);
            throw new Error("It didn't go through on QIE. Nothing left your wallet but the network fee.");
          }
          tx = hash;
        }
      } else {
        // Already sent: make sure it is confirmed, never send it again.
        h.patch(sign, { state: "progress", tx, startedAt: Date.now() });
        await readClient(rec?.chainId ?? lands.chainId).waitForTransactionReceipt({ hash: tx }).catch(() => undefined);
      }
      h.patch(sign, { state: "done", tx, note: undefined });

      // ---- Land ----
      if (ATOMIC_LEGS.has(leg.kind)) {
        const now = await balanceOf(lands, owner);
        // A send lands what was sent (the recipient's other incoming funds aren't this transfer's).
        const arrived = leg.kind === "send" ? expect : before !== null && now > before ? now - before : lesser(expect, now);
        carry = arrived;
        h.patch(sign, { note: `${amountText(arrived, lands)} ${lands.symbol} arrived` });
        await report(i, { tx, arrived: arrived.toString(), final: last, before: before?.toString(), expect: expect.toString(), target: target(lands) });
        dropMemo(run.id, i);
        continue;
      }
      await report(i, { tx, before: before?.toString(), expect: expect.toString(), requestId, target: target(lands) });
      dropMemo(run.id, i);
      step = land;
      h.patch(land, { state: "progress", startedAt: Date.now() });
      if (leg.kind === "relay" && requestId) {
        for (;;) {
          const st = await relayStatus(requestId);
          if (st === "success") break;
          if (st === "refund") throw new Error(`Relay sent your ${leg.from.symbol} back on ${chainName(leg.from.chainId)}`);
          await sleep(POLL_MS);
        }
      }
      // Without a "before" (an old record), count no more than the leg was quoted to bring and the wallet holds.
      const arrived = !readable ? (expect > 1n ? expect : run.quotedOut) : before !== null ? await waitArrival(lands, owner, before, expect) : lesser(expect, await balanceOf(lands, owner));
      carry = arrived;
      h.patch(land, { state: "done", note: `${amountText(arrived, lands)} ${lands.symbol} arrived` });
      await report(i, { tx, arrived: arrived.toString(), final: last });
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
    case "qie-lock-eth":
      return writeContract(wagmiConfig, { address: a.contract, abi: qieBridgeV1Abi, functionName: "lock", value: amount, chainId: a.chainId });
    case "qie-burn-wbnb":
    case "qie-burn-weth":
    case "bsc-burn-wqie":
    case "eth-burn-wqie":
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
  await ensureGas({
    chainId,
    user: h.user,
    need: await gasNeeded(chainId, GAS.relaySource),
    ask: () => api.drip(transferId),
    onCover: () => h.patch(step, { state: "progress", note: COPY.gasCover, startedAt: Date.now(), etaSeconds: 15 }),
  });
}
