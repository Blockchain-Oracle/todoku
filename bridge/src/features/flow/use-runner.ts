"use client";

import { useCallback, useRef, useState } from "react";
import { type Address, BaseError, erc20Abi, formatUnits, type Hash, parseAbi, parseEther, UserRejectedRequestError } from "viem";
import { useAppKitProvider } from "@reown/appkit/react";
import { useConnection } from "wagmi";
import { sendTransaction, switchChain, writeContract } from "wagmi/actions";

import { QUOTE } from "@/config/constants";
import { COPY } from "@/config/copy";
import { QIE_CHAIN_ID, QIE_CONTRACTS } from "@/config/qie";
import { findChain } from "@/engine/chains";
import { BSC_LANE, ETH_LANE, qieBridgeV1Abi } from "@/engine/lanes";
import { LANE_INFO, type Route, ROUTER_NAME } from "@/engine/route";
import type { RouterId } from "@/engine/routers/types";
import { vmOf } from "@/engine/vm";
import type { Token } from "@/engine/tokens";
import { readClient } from "@/features/balances/clients";
import type { CoverStep } from "@/config/gas";
import { wagmiConfig } from "@/features/wallets/config";
import { formatAmount, shortAddress } from "@/lib/format";

import { logoFor, planFor, planVia } from "@/engine/pairs";

import { api, type ServerTransfer } from "./api";
import { coverNeed, ensureGas, ensureVmGas, gasNeeded } from "./gas";
import { type LocalTransfer, newTransferId, saveLocal } from "./local-store";
import { amountText, PlanError, type PlanRun, planSteps, runPlan } from "./plan-exec";
import { depositSeen, permitDeposit, relaySeen, signAndPost } from "./relay-steps";
import { sendSolana, sendTon, sendTron, type SolanaWallet, type TronWallet } from "./vm-steps";

/**
 * The step runner (fidelity flows §3.1): source signatures → Relay's fill → fee cover if needed → the user's release
 * signature on the lane chain → QIE pays native QIE → (optional) wrap into WQIE and/or send to someone else on QIE.
 * Saved after every step. A decline or a revert stops at that step with its reason; "Try again" resumes there and
 * never re-sends a step that already has a transaction. Nothing here holds funds: every leg pays the user's own
 * address, and only the user's own last step sends anywhere else.
 */

export type StepState = "preview" | "active" | "progress" | "done" | "failed" | "skipped";
export interface StepView {
  id: string;
  label: string;
  chainId: number;
  /** "you" = a wallet signature; "wait" = someone else's leg. */
  who: "you" | "wait";
  state: StepState;
  tx?: string;
  /** Who gives the estimate (the timer says "over Relay's estimate"). */
  etaBy?: string;
  etaSeconds?: number;
  startedAt?: number;
  note?: string;
}

export type Phase = "idle" | "running" | "done" | "refunded" | "failed";

export interface TransferMeta {
  id: string;
  /** What lands (a plan's target; native QIE for the lane engine, shown as WQIE when deliver is "wqie"). */
  to?: Token;
  fromSymbol: string;
  fromChainId: number;
  fromLogo?: string;
  fromAmountText: string;
  /** Native QIE expected (18 decimals), then what actually landed once known. */
  qie: bigint;
  deliver: "qie" | "wqie";
  recipient: string | null;
  recipientName: string | null;
}

const POLL_MS = 3_000;
/** How long the tracker watches a deposit address before asking the person to check (exchanges can take a while). */
const DEPOSIT_WAIT_MS = 60 * 60_000;
/** Native QIE kept back for the gas of the last step on QIE (QIE gas is ~1 gwei: a wrap costs ~0.00005 QIE). */
export const QIE_GAS_RESERVE = parseEther("0.01");
const wqieAbi = parseAbi(["function deposit() payable", "function transfer(address to, uint256 amount) returns (bool)"]);
const LANE_ADDR = {
  bsc: { bridge: BSC_LANE.bscBridge, wqie: BSC_LANE.bscWqie },
  eth: { bridge: ETH_LANE.vault, wqie: ETH_LANE.ethWqie },
} as const;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const qieText = (raw: bigint) => formatAmount(Number(formatUnits(raw, 18)));

function isRejection(error: unknown): boolean {
  return error instanceof BaseError ? Boolean(error.walk((e) => e instanceof UserRejectedRequestError)) : (error as { code?: number })?.code === 4001;
}

function reason(error: unknown): string {
  if (error instanceof BaseError) return error.shortMessage;
  return error instanceof Error ? error.message.split("\n")[0] : String(error);
}

/** A transaction's confirmation, honestly: about three blocks, never under 6 s. */
function confirmSeconds(chainId: number): number {
  return Math.max(6, Math.round((findChain(chainId)?.blockMs ?? 3_000) * 3) / 1000);
}

function sourceLabel(id: string, symbol: string, chainId: number, amount: string): string {
  const chain = findChain(chainId)?.name ?? "";
  if (id.startsWith("approve")) return `Allow ${symbol} on ${chain}`;
  if (id.startsWith("deposit")) return `Send ${amount} ${symbol} on ${chain}`;
  if (id.startsWith("authorize")) return `Sign to send ${amount} ${symbol} · no gas`;
  return `Sign on ${chain}`;
}

function recipientLabel(meta: Pick<TransferMeta, "recipient" | "recipientName">): string {
  return meta.recipientName ?? (meta.recipient ? shortAddress(meta.recipient) : "");
}

/** The steps after the user's source signatures, in plain words: WQIE is the bridge's inside, never the headline. */
function laterSteps(lane: "bsc" | "eth", fillEta: number, meta: Pick<TransferMeta, "deliver" | "recipient" | "recipientName">, router: RouterId = "relay"): StepView[] {
  const info = LANE_INFO[lane];
  const steps: StepView[] = [
    { id: "fill", label: `${ROUTER_NAME[router]} moves it to ${info.name}`, chainId: info.chainId, who: "wait", state: "preview", etaSeconds: fillEta, etaBy: ROUTER_NAME[router] },
    { id: "cover", label: `Gas on ${info.name}`, chainId: info.chainId, who: "wait", state: "preview", etaSeconds: 15 },
    { id: "burn", label: `Release your QIE`, chainId: info.chainId, who: "you", state: "preview", note: `One signature on ${info.name}` },
    { id: "release", label: "Native QIE lands on QIE", chainId: QIE_CHAIN_ID, who: "wait", state: "preview", etaSeconds: info.medianSeconds },
  ];
  if (meta.deliver === "wqie") steps.push({ id: "wrap", label: "Wrap into WQIE on QIE", chainId: QIE_CHAIN_ID, who: "you", state: "preview" });
  if (meta.recipient) steps.push({ id: "send", label: `Send to ${recipientLabel(meta)} on QIE`, chainId: QIE_CHAIN_ID, who: "you", state: "preview" });
  return steps;
}

export function initialSteps(route: Route, from: Token, amount: string, meta: Pick<TransferMeta, "deliver" | "recipient" | "recipientName">): StepView[] {
  const lane = LANE_INFO[route.lane];
  const source = route.gas.find((g) => g.chainId === from.chainId);
  return [
    ...(source?.how === "cover" ? [{ id: "gas-source", label: COPY.gasCoverStep(source.symbol), chainId: from.chainId, who: "wait" as const, state: "preview" as StepState, etaSeconds: 15 }] : []),
    ...route.steps.map((s) => ({
      id: s.id,
      label: sourceLabel(s.id, from.symbol, s.chainId, amount),
      chainId: s.chainId,
      who: "you" as const,
      state: "preview" as StepState,
      etaSeconds: confirmSeconds(s.chainId),
    })),
    ...laterSteps(route.lane, Math.max(5, route.etaSeconds - lane.medianSeconds), meta, route.router),
  ];
}

/**
 * A deposit is done when its receipt lands, or when Relay has seen the user's deposit for this request: a wallet can
 * replace the transaction (speed up, resubmit), and the first hash then never confirms (seen live 2026-11-29).
 */
async function waitDeposit(chainId: number, hash: Hash, requestId: string | null): Promise<Hash> {
  const client = readClient(chainId);
  for (;;) {
    const receipt = await client.getTransactionReceipt({ hash }).catch(() => null);
    if (receipt) return hash;
    if (requestId) {
      const seen = await relaySeen(requestId);
      if (seen.inTx) return seen.inTx as Hash;
    }
    await sleep(POLL_MS);
  }
}

type Ctx = { route: Route | null; local: LocalTransfer; meta: TransferMeta; quotedAt: number };

export function useRunner() {
  const { address, chainId: walletChain, connector } = useConnection();
  // The other wallets a Solana or Tron source signs with (TON goes through TON Connect).
  const { walletProvider: solanaWallet } = useAppKitProvider<SolanaWallet>("solana");
  const { walletProvider: tronWallet } = useAppKitProvider<TronWallet>("tron");
  const [steps, setSteps] = useState<StepView[]>([]);
  const [phase, setPhase] = useState<Phase>("idle");
  const [error, setError] = useState<string | null>(null);
  const [transfer, setTransfer] = useState<ServerTransfer | null>(null);
  const [meta, setMeta] = useState<TransferMeta | null>(null);
  /** Todoku's server hasn't answered three polls in a row: "can't read the status", not "slow". */
  const [offline, setOffline] = useState(false);
  const running = useRef(false);
  const ctx = useRef<Ctx | null>(null);
  const plan = useRef<(PlanRun & { slippageBps: number | null }) | null>(null);

  const patch = useCallback((id: string, next: Partial<StepView>) => setSteps((list) => list.map((s) => (s.id === id ? { ...s, ...next } : s))), []);

  const ensureChain = useCallback(
    async (target: number) => {
      const current = wagmiConfig.state.chainId ?? walletChain;
      if (current !== target) await switchChain(wagmiConfig, { chainId: target });
    },
    [walletChain],
  );

  const waitFor = useCallback(async (id: string, done: (t: ServerTransfer) => boolean): Promise<ServerTransfer> => {
    let misses = 0;
    for (;;) {
      const t = await api.get(id).catch(() => null);
      if (t) {
        misses = 0;
        setOffline(false);
        setTransfer(t);
        if (done(t)) return t;
      } else if (++misses >= 3) setOffline(true);
      await sleep(POLL_MS);
    }
  }, []);

  /** Make sure the server holds this transfer (idempotent: the id is the key). */
  const ensureRecorded = useCallback(async (local: LocalTransfer) => {
    const existing = await api.get(local.id).catch(() => null);
    if (existing) return existing;
    return api.create({
      id: local.id,
      user: local.user,
      from: { chainId: local.fromChainId, token: local.fromToken, symbol: local.fromSymbol, decimals: local.fromDecimals, amount: local.fromAmount, usd: local.fromUsd },
      router: local.router,
      lane: local.lane,
      requestId: local.requestId,
      quotedQie: local.quotedQie,
      minQie: local.minQie,
      sourceTx: local.sourceTx,
      via: local.depositAddress ? "deposit" : undefined,
      deliver: local.deliver ?? "qie",
      recipient: local.recipient ?? null,
    });
  }, []);

  const run = useCallback(async () => {
    const c = ctx.current;
    if (!c || !address || running.current) return;
    running.current = true;
    setPhase("running");
    setError(null);
    const { route, local, meta: m } = c;
    const lane = LANE_INFO[local.lane];
    const wallet = connector?.name ?? "your wallet";
    let currentStep = "";
    try {
      // 1. The router's steps on the source chain (approve, deposit), unless the deposit already went out. A deposit is
      // never sent from an expired quote (a Try again minutes later): start again for a fresh price instead.
      if (route && !local.sourceTx && Date.now() - c.quotedAt > QUOTE.freshMs) throw new Error(COPY.quoteExpired);
      if (local.depositAddress && !local.sourceTx) {
        // Sent to a deposit address from anywhere: wait (up to an hour) until Relay sees it arrive.
        currentStep = "deposit";
        patch("deposit", { state: "progress", startedAt: Date.now() });
        if (!local.requestId) throw new Error("Relay gave this deposit address no request to follow");
        local.sourceTx = await depositSeen(local.requestId, DEPOSIT_WAIT_MS);
        await saveLocal({ ...local, state: "started" });
        patch("deposit", { state: "done", tx: local.sourceTx, note: undefined });
      }
      if (route && !local.sourceTx) {
        // Gas on the source chain first, when the route says Todoku covers it (read again now: it may have arrived).
        const source = route.gas.find((g) => g.chainId === local.fromChainId);
        if (source?.how === "cover" && vmOf(local.fromChainId) !== "evm" && local.origin) {
          // Solana or Tron: Todoku's fee cover sends the chain's coin to the sending wallet first.
          currentStep = "gas-source";
          const got = await ensureVmGas({
            chainId: local.fromChainId,
            owner: local.origin,
            token: local.fromToken,
            need: BigInt(source.need),
            onCover: () => patch("gas-source", { state: "progress", startedAt: Date.now() }),
          });
          patch("gas-source", got === "held" ? { state: "skipped", note: "You have it" } : { state: "done" });
        } else if (source?.how === "cover") {
          currentStep = "gas-source";
          // One cover a day per chain: when the release is on this same chain, it pays for that too.
          const steps: CoverStep[] = lane.chainId === local.fromChainId ? ["source", "burn"] : ["source"];
          const got = await ensureGas({
            chainId: local.fromChainId,
            user: address,
            need: await coverNeed(local.fromChainId, steps),
            ask: () => api.cover({ steps, chainId: local.fromChainId, user: address, token: local.fromToken }),
            onCover: () => patch("gas-source", { state: "progress", startedAt: Date.now() }),
          });
          patch("gas-source", got === "held" ? { state: "skipped", note: "You have it" } : { state: "done" });
        }
        for (const step of route.steps) {
          if (local.doneSteps.includes(step.id)) continue;
          currentStep = step.id;
          patch(step.id, { state: "active", startedAt: Date.now() });
          if (step.svm || step.tvm || step.ton) {
            // Solana, Tron or TON: that chain's wallet sends it; Relay's record of the deposit is the source tx.
            if (!local.origin) throw new Error("Connect the wallet you're sending from");
            if (step.svm) {
              if (!solanaWallet) throw new Error("Connect your Solana wallet");
              await sendSolana(step, local.origin, solanaWallet);
            } else if (step.tvm) {
              if (!tronWallet) throw new Error("Connect your Tron wallet");
              await sendTron(step, local.origin, tronWallet);
            } else await sendTon(step);
            if (step === route.steps.at(-1)) {
              patch(step.id, { state: "progress", note: "Waiting for Relay to see it", startedAt: Date.now() });
              if (!local.requestId) throw new Error("Relay gave this route no request to follow");
              local.sourceTx = await depositSeen(local.requestId);
              await saveLocal({ ...local, state: "started" });
              patch(step.id, { tx: local.sourceTx, note: undefined });
            }
            local.doneSteps.push(step.id);
            await saveLocal(local);
            patch(step.id, { state: "done" });
            continue;
          }
          await ensureChain(step.chainId);
          if (step.sign) {
            // Gasless USDC: sign a message, Relay moves the USDC and pays the gas; its deposit is the source tx.
            const extra = await signAndPost(step, address);
            for (const next of extra) {
              const hash = await sendTransaction(wagmiConfig, { to: next.tx!.to, data: next.tx!.data, value: BigInt(next.tx!.value || "0"), chainId: next.chainId });
              await readClient(next.chainId).waitForTransactionReceipt({ hash });
            }
            patch(step.id, { state: "progress", note: "Relay is moving it", startedAt: Date.now() });
            if (!local.requestId) throw new Error("Relay gave this route no request to follow");
            local.sourceTx = await permitDeposit(local.requestId);
            await saveLocal({ ...local, state: "started" });
            patch(step.id, { tx: local.sourceTx, note: undefined });
          } else if (step.tx) {
            const hash = await sendTransaction(wagmiConfig, { to: step.tx.to, data: step.tx.data, value: BigInt(step.tx.value || "0"), chainId: step.chainId });
            patch(step.id, { state: "progress", tx: hash, startedAt: Date.now() });
            const isDeposit = step.id.startsWith("deposit") || step === route.steps.at(-1);
            if (isDeposit) {
              local.sourceTx = hash;
              await saveLocal({ ...local, state: "started" });
              const landed = await waitDeposit(step.chainId, hash, local.requestId);
              local.sourceTx = landed;
              patch(step.id, { tx: landed });
            } else {
              await readClient(step.chainId).waitForTransactionReceipt({ hash });
            }
          } else continue;
          local.doneSteps.push(step.id);
          await saveLocal(local);
          patch(step.id, { state: "done" });
        }
      }
      currentStep = "fill";
      patch("fill", { state: "progress", startedAt: Date.now() });
      setTransfer(await ensureRecorded(local));

      // 2. Relay fills on the lane chain.
      const filled = await waitFor(local.id, (t) => t.state !== "started");
      if (filled.state === "refunded") {
        patch("fill", { state: "failed", note: `${ROUTER_NAME[local.router]} sent your ${local.fromSymbol} back on ${findChain(local.fromChainId)?.name}`, tx: filled.tx.refund ?? undefined });
        setPhase("refunded");
        await saveLocal({ ...local, state: "refunded" });
        return;
      }
      patch("fill", { state: "done", tx: filled.tx.fill ?? undefined, note: undefined });
      await saveLocal({ ...local, state: "filled" });

      if (!filled.tx.burn) {
        // 3. Gas for the release: the router's top-up, the user's own, or the fee cover.
        currentStep = "cover";
        const client = readClient(lane.chainId);
        const got = await ensureGas({
          chainId: lane.chainId,
          user: address,
          need: await gasNeeded(lane.chainId, lane.burnGas),
          ask: () => api.drip(local.id),
          onCover: () => patch("cover", { state: "progress", note: COPY.gasCover, startedAt: Date.now() }),
        });
        patch("cover", got === "held" ? { state: "skipped", note: route?.gasTopup ? COPY.gasRelay : "You have it" } : { state: "done", note: undefined });

        // 4. The release: burn exactly what this transfer brought, checked against a fresh balance and a fresh lane.
        currentStep = "burn";
        const lanes = await api.lanes();
        if (local.lane === "bsc" && lanes.bsc.paused) throw new Error(COPY.lanePaused(lane.name));
        const arrived = BigInt(filled.wqieArrived ?? "0");
        const held = await client.readContract({ address: LANE_ADDR[local.lane].wqie, abi: erc20Abi, functionName: "balanceOf", args: [address] });
        const amount = arrived < held ? arrived : held;
        if (amount <= 0n) throw new Error("The bridge token from this transfer isn't in your wallet any more");
        patch("burn", { state: "active", label: `Release ${qieText(amount)} QIE`, startedAt: Date.now() });
        await ensureChain(lane.chainId);
        await client.simulateContract({ account: address, address: LANE_ADDR[local.lane].bridge, abi: qieBridgeV1Abi, functionName: "burn", args: [amount] });
        const burnTx = await writeContract(wagmiConfig, { address: LANE_ADDR[local.lane].bridge, abi: qieBridgeV1Abi, functionName: "burn", args: [amount], chainId: lane.chainId });
        patch("burn", { state: "progress", tx: burnTx, startedAt: Date.now(), etaSeconds: confirmSeconds(lane.chainId) });
        local.burnTx = burnTx;
        await saveLocal({ ...local, state: "burning" });
        await client.waitForTransactionReceipt({ hash: burnTx });
        await api.reportBurn(local.id, burnTx);
        patch("burn", { state: "done", note: undefined });
      } else {
        patch("cover", { state: "skipped" });
        patch("burn", { state: "done", tx: filled.tx.burn, note: undefined });
      }

      // 5. QIE's bridge pays native QIE at the same address on QIE.
      currentStep = "release";
      patch("release", { state: "progress", startedAt: Date.now() });
      const done = await waitFor(local.id, (t) => t.state === "done");
      const released = BigInt(done.releasedQie ?? "0");
      setMeta((prev) => (prev ? { ...prev, qie: released } : prev));
      patch("release", { state: "done", tx: done.tx.release ?? undefined, note: `${qieText(released)} QIE arrived` });

      // 6. The user's own last step on QIE: wrap into WQIE and/or send to someone else (keeps a little QIE for gas).
      if ((m.deliver === "wqie" || m.recipient) && !done.tx.finish) {
        const qie = readClient(QIE_CHAIN_ID);
        const balance = await qie.getBalance({ address });
        const spendable = balance > QIE_GAS_RESERVE ? balance - QIE_GAS_RESERVE : 0n;
        const amount = released < spendable ? released : spendable;
        if (amount <= 0n) throw new Error("Not enough QIE on QIE for this last step");
        let last: Hash | null = null;
        if (m.deliver === "wqie") {
          currentStep = "wrap";
          patch("wrap", { state: "active", label: `Wrap ${qieText(amount)} QIE into WQIE`, startedAt: Date.now() });
          await ensureChain(QIE_CHAIN_ID);
          last = await writeContract(wagmiConfig, { address: QIE_CONTRACTS.wqie, abi: wqieAbi, functionName: "deposit", value: amount, chainId: QIE_CHAIN_ID });
          patch("wrap", { state: "progress", tx: last, startedAt: Date.now(), etaSeconds: confirmSeconds(QIE_CHAIN_ID) });
          await qie.waitForTransactionReceipt({ hash: last });
          patch("wrap", { state: "done" });
        }
        if (m.recipient) {
          currentStep = "send";
          patch("send", { state: "active", startedAt: Date.now() });
          await ensureChain(QIE_CHAIN_ID);
          last =
            m.deliver === "wqie"
              ? await writeContract(wagmiConfig, { address: QIE_CONTRACTS.wqie, abi: wqieAbi, functionName: "transfer", args: [m.recipient as `0x${string}`, amount], chainId: QIE_CHAIN_ID })
              : await sendTransaction(wagmiConfig, { to: m.recipient as `0x${string}`, value: amount, chainId: QIE_CHAIN_ID });
          patch("send", { state: "progress", tx: last, startedAt: Date.now(), etaSeconds: confirmSeconds(QIE_CHAIN_ID) });
          await qie.waitForTransactionReceipt({ hash: last });
          patch("send", { state: "done", note: `${qieText(amount)} ${m.deliver === "wqie" ? "WQIE" : "QIE"} sent` });
        }
        if (last) setTransfer(await api.reportFinish(local.id, last));
      } else if (done.tx.finish) {
        patch("wrap", { state: "done" });
        patch("send", { state: "done", tx: done.tx.finish });
      }
      await saveLocal({ ...local, state: "done" });
      setPhase("done");
    } catch (e) {
      const message = isRejection(e) ? `You declined in ${wallet}. Nothing was sent.` : reason(e);
      if (currentStep) patch(currentStep, { state: "failed", note: message });
      setError(message);
      setPhase("failed");
    } finally {
      running.current = false;
    }
  }, [address, connector, ensureChain, ensureRecorded, patch, waitFor, solanaWallet, tronWallet]);

  /** A plan route (every QIE bridge route but anything → native QIE): legs run in the user's wallet, read from chain. */
  const runPlanned = useCallback(async () => {
    const p = plan.current;
    if (!p || !address || running.current) return;
    running.current = true;
    setPhase("running");
    setError(null);
    const wallet = connector?.name ?? "your wallet";
    try {
      const { arrived } = await runPlan(p, { user: address, wallet, patch, ensureChain, setTransfer, slippageBps: p.slippageBps, solanaWallet, tronWallet });
      setMeta((m) => (m ? { ...m, qie: arrived } : m));
      setPhase("done");
    } catch (e) {
      const cause = e instanceof PlanError ? e.cause : e;
      const message = isRejection(cause) ? `You declined in ${wallet}. Nothing was sent.` : reason(cause);
      if (e instanceof PlanError) patch(e.step, { state: "failed", note: message });
      setError(message);
      setPhase("failed");
    } finally {
      running.current = false;
    }
  }, [address, connector, ensureChain, patch, solanaWallet, tronWallet]);

  const startPlan = useCallback(
    (route: Route, from: Token, to: Token, text: string, rawAmount: bigint, slippageBps: number | null, recipient: { address: string; name: string | null } | null = null, origin?: string) => {
      // The legs this route was priced on (QIE can leave on either lane; a recipient adds who's paid): never re-derived.
      const legs = route.plan ?? planFor(from, to);
      if (!address || !legs) return;
      const id = newTransferId();
      ctx.current = null;
      plan.current = { id, from, to, amount: rawAmount, legs, firstSteps: route.steps.length ? route.steps : null, quotedAt: Date.now(), requestId: route.requestId, fromUsd: route.usdIn, quotedOut: route.qieOut, minOut: route.qieOutMin, record: null, slippageBps, gas: route.gas, recipient: (recipient?.address as Address | undefined) ?? null, origin };
      setMeta({ id, to, fromSymbol: from.symbol, fromChainId: from.chainId, fromLogo: from.logo, fromAmountText: text, qie: route.qieOut, deliver: "qie", recipient: recipient?.address ?? null, recipientName: recipient?.name ?? null });
      setTransfer(null);
      setSteps(planSteps(legs));
      void runPlanned();
    },
    [address, runPlanned],
  );

  /** Continue a plan from the server's record (any browser): done legs are skipped. */
  const resumePlan = useCallback(
    (t: ServerTransfer, slippageBps: number | null = null) => {
      if (!t.to) return;
      const from: Token = { chainId: t.from.chainId, address: t.from.token, symbol: t.from.symbol, name: t.from.symbol, decimals: t.from.decimals, logo: logoFor(t.from.chainId, t.from.token, t.from.symbol) };
      const to: Token = { chainId: t.to.chainId, address: t.to.token, symbol: t.to.symbol, name: t.to.symbol, decimals: t.to.decimals, logo: logoFor(t.to.chainId, t.to.token, t.to.symbol), wrapped: t.to.symbol === "WQIE" };
      const legs = planVia(from, to, t.lane, Boolean(t.recipient));
      if (!legs) return;
      ctx.current = null;
      plan.current = { id: t.id, from, to, amount: BigInt(t.from.amount), legs, firstSteps: null, quotedAt: 0, requestId: t.requestId, fromUsd: t.from.usd === null ? null : Number(t.from.usd), quotedOut: BigInt(t.quotedQie), minOut: BigInt(t.minQie), record: t, slippageBps, gas: null, recipient: (t.recipient as Address | null) ?? null };
      setMeta({ id: t.id, to, fromSymbol: from.symbol, fromChainId: from.chainId, fromLogo: from.logo, fromAmountText: amountText(BigInt(t.from.amount), from), qie: BigInt(t.releasedQie ?? t.quotedQie), deliver: "qie", recipient: t.recipient ?? null, recipientName: null });
      setTransfer(t);
      setSteps(planSteps(legs));
      void runPlanned();
    },
    [runPlanned],
  );

  /** Start a new transfer for this route. */
  const start = useCallback(
    (route: Route, from: Token, amountText: string, rawAmount: bigint, options: { deliver: "qie" | "wqie"; recipient: string | null; recipientName: string | null; origin?: string }) => {
      if (!address) return;
      const local: LocalTransfer = {
        id: newTransferId(),
        createdAt: Date.now(),
        user: address,
        fromChainId: from.chainId,
        fromToken: from.address,
        fromSymbol: from.symbol,
        fromAmount: rawAmount.toString(),
        fromDecimals: from.decimals,
        fromLogo: from.logo,
        fromUsd: route.usdIn,
        router: route.router,
        requestId: route.requestId,
        lane: route.lane,
        quotedQie: route.qieOut.toString(),
        minQie: route.qieOutMin.toString(),
        doneSteps: [],
        deliver: options.deliver,
        recipient: options.recipient,
        recipientName: options.recipientName,
        origin: options.origin,
        state: "signing",
      };
      const m: TransferMeta = { id: local.id, fromSymbol: from.symbol, fromChainId: from.chainId, fromLogo: from.logo, fromAmountText: amountText, qie: route.qieOut, deliver: options.deliver, recipient: options.recipient, recipientName: options.recipientName };
      ctx.current = { route, local, meta: m, quotedAt: Date.now() };
      setMeta(m);
      setTransfer(null);
      setSteps(initialSteps(route, from, amountText, options));
      void run();
    },
    [address, run],
  );

  /**
   * "Send from an exchange or another wallet" (A3): Relay's deposit address takes the money from anywhere; the card
   * watches for it, then the transfer runs on as usual (fill, release in the EVM wallet, QIE lands).
   */
  const startDeposit = useCallback(
    (
      route: Route,
      from: Token,
      amountText: string,
      rawAmount: bigint,
      deposit: { address: string; requestId: string; wqieOut: string; wqieMin: string },
      options: { deliver: "qie" | "wqie"; recipient?: string | null; recipientName?: string | null },
    ) => {
      if (!address) return;
      const local: LocalTransfer = {
        id: newTransferId(),
        createdAt: Date.now(),
        user: address,
        fromChainId: from.chainId,
        fromToken: from.address,
        fromSymbol: from.symbol,
        fromAmount: rawAmount.toString(),
        fromDecimals: from.decimals,
        fromLogo: from.logo,
        fromUsd: route.usdIn,
        router: "relay",
        requestId: deposit.requestId,
        lane: "bsc",
        // The deposit address's own price (it can cost more than the wallet route: an address is swept on chain).
        quotedQie: deposit.wqieOut,
        minQie: deposit.wqieMin,
        doneSteps: [],
        deliver: options.deliver,
        // Opened from Todoku with its wallet as the recipient: the QIE goes on there, as for a wallet transfer.
        recipient: options.recipient ?? null,
        recipientName: options.recipientName ?? null,
        depositAddress: deposit.address,
        state: "signing",
      };
      const m: TransferMeta = { id: local.id, fromSymbol: from.symbol, fromChainId: from.chainId, fromLogo: from.logo, fromAmountText: amountText, qie: BigInt(deposit.wqieOut), deliver: options.deliver, recipient: options.recipient ?? null, recipientName: options.recipientName ?? null };
      ctx.current = { route: null, local, meta: m, quotedAt: Date.now() };
      setMeta(m);
      setTransfer(null);
      setSteps([
        { id: "deposit", label: `Send ${amountText} ${from.symbol} on ${findChain(from.chainId)?.name} to ${shortAddress(deposit.address)}`, chainId: from.chainId, who: "you", state: "preview", note: "From any wallet or exchange · Todoku is watching for it" },
        ...laterSteps("bsc", 30, m, "relay"),
      ]);
      void run();
    },
    [address, run],
  );

  /** Continue a saved transfer (after a reload, in another browser, from Activity) from where the server says it is. */
  const resume = useCallback(
    (local: LocalTransfer) => {
      const amount = formatAmount(Number(formatUnits(BigInt(local.fromAmount), local.fromDecimals)));
      const m: TransferMeta = {
        id: local.id,
        fromSymbol: local.fromSymbol,
        fromChainId: local.fromChainId,
        fromLogo: local.fromLogo,
        fromAmountText: amount,
        qie: BigInt(local.quotedQie),
        deliver: local.deliver ?? "qie",
        recipient: local.recipient ?? null,
        recipientName: local.recipientName ?? null,
      };
      ctx.current = { route: null, local, meta: m, quotedAt: 0 };
      setMeta(m);
      setTransfer(null);
      setSteps([
        { id: "deposit", label: sourceLabel("deposit", local.fromSymbol, local.fromChainId, amount), chainId: local.fromChainId, who: "you", state: local.sourceTx ? "done" : "failed", tx: local.sourceTx },
        ...laterSteps(local.lane, 30, m, local.router),
      ]);
      void run();
    },
    [run],
  );

  /** Resume at the step that failed (a decline, a revert, a timeout). */
  const retry = useCallback(() => {
    setSteps((list) => list.map((s) => (s.state === "failed" ? { ...s, state: "preview", note: undefined } : s)));
    if (plan.current) {
      const p = plan.current;
      // Pick up the server's latest record so legs that finished are skipped.
      void api
        .get(p.id)
        .then((t) => (plan.current = { ...p, record: t }))
        .catch(() => undefined)
        .finally(() => void runPlanned());
      return;
    }
    void run();
  }, [run, runPlanned]);

  /** Back to a fresh card; a transfer still moving keeps going on the server and stays in Activity. */
  const reset = useCallback(() => {
    if (running.current) return;
    ctx.current = null;
    plan.current = null;
    setSteps([]);
    setPhase("idle");
    setError(null);
    setTransfer(null);
    setMeta(null);
  }, []);

  return { steps, phase, error, transfer, meta, offline, wallet: { name: connector?.name ?? "your wallet", icon: connector?.icon }, start, startDeposit, resume, startPlan, resumePlan, retry, reset };
}

export type Runner = ReturnType<typeof useRunner>;
