"use client";

import { useCallback, useRef, useState } from "react";
import { BaseError, erc20Abi, formatUnits, type Hash, UserRejectedRequestError } from "viem";
import { useConnection } from "wagmi";
import { sendTransaction, switchChain, writeContract } from "wagmi/actions";

import { COPY } from "@/config/copy";
import { chainById, findChain } from "@/engine/chains";
import { BSC_LANE, ETH_LANE, qieBridgeV1Abi } from "@/engine/lanes";
import { LANE_INFO, type Route } from "@/engine/route";
import type { Token } from "@/engine/tokens";
import { readClient } from "@/features/balances/clients";
import { wagmiConfig } from "@/features/wallets/config";
import { formatAmount } from "@/lib/format";

import { api, type ServerTransfer } from "./api";
import { type LocalTransfer, newTransferId, saveLocal } from "./local-store";

/**
 * The step runner (fidelity flows §3.1): source signatures → Relay's fill → fee cover if needed → the user's burn →
 * QIE's release. Saved after every step. A decline or a revert stops at that step with its reason; "Try again"
 * resumes there and never re-sends a step that already has a transaction. Nothing here holds funds: every leg pays
 * the user's own address.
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
  etaSeconds?: number;
  startedAt?: number;
  note?: string;
}

export type Phase = "review" | "running" | "done" | "refunded" | "failed";

const POLL_MS = 3_000;
const COVER_TIMEOUT_MS = 120_000;
const LANE_ADDR = {
  bsc: { bridge: BSC_LANE.bscBridge, wqie: BSC_LANE.bscWqie },
  eth: { bridge: ETH_LANE.vault, wqie: ETH_LANE.ethWqie },
} as const;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function isRejection(error: unknown): boolean {
  return error instanceof BaseError ? Boolean(error.walk((e) => e instanceof UserRejectedRequestError)) : (error as { code?: number })?.code === 4001;
}

function reason(error: unknown): string {
  if (error instanceof BaseError) return error.shortMessage;
  return error instanceof Error ? error.message.split("\n")[0] : String(error);
}

function stepLabel(id: string, symbol: string, chainId: number, amount: string): string {
  const chain = findChain(chainId)?.name ?? "";
  if (id.startsWith("approve")) return `Allow ${symbol} on ${chain}`;
  if (id.startsWith("deposit")) return `Send ${amount} ${symbol} on ${chain}`;
  return `Sign on ${chain}`;
}

function laterSteps(lane: "bsc" | "eth", fillEta: number): StepView[] {
  const info = LANE_INFO[lane];
  return [
    { id: "fill", label: `Relay delivers WQIE on ${info.name}`, chainId: info.chainId, who: "wait", state: "preview", etaSeconds: fillEta },
    { id: "cover", label: `Network fee on ${info.name}`, chainId: info.chainId, who: "wait", state: "preview" },
    { id: "burn", label: `Burn WQIE on ${info.name} for QIE`, chainId: info.chainId, who: "you", state: "preview" },
    { id: "release", label: "QIE's bridge pays QIE on QIE", chainId: 1990, who: "wait", state: "preview", etaSeconds: info.medianSeconds },
  ];
}

export function initialSteps(route: Route, from: Token, amount: string): StepView[] {
  const lane = LANE_INFO[route.lane];
  return [
    ...route.steps.map((s) => ({ id: s.id, label: stepLabel(s.id, from.symbol, s.chainId, amount), chainId: s.chainId, who: "you" as const, state: "preview" as StepState })),
    ...laterSteps(route.lane, Math.max(5, route.etaSeconds - lane.medianSeconds)),
  ];
}

/** Relay's own view of a request (keyless, CORS-open): which deposit it saw, and whether it filled. */
async function relaySeen(requestId: string): Promise<{ inTx?: string; filled: boolean; refunded: boolean }> {
  const response = await fetch(`https://api.relay.link/intents/status/v3?requestId=${requestId}`, { cache: "no-store" }).catch(() => null);
  if (!response?.ok) return { filled: false, refunded: false };
  const s = (await response.json()) as { status?: string; inTxHashes?: string[]; txHashes?: string[] };
  return { inTx: s.inTxHashes?.[0], filled: s.status === "success" && Boolean(s.txHashes?.[0]), refunded: s.status === "refund" };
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

type Ctx = { route: Route | null; from: Token | null; amount: string; local: LocalTransfer };

export function useRunner() {
  const { address, chainId: walletChain, connector } = useConnection();
  const [steps, setSteps] = useState<StepView[]>([]);
  const [phase, setPhase] = useState<Phase>("review");
  const [error, setError] = useState<string | null>(null);
  const [transfer, setTransfer] = useState<ServerTransfer | null>(null);
  const running = useRef(false);
  const ctx = useRef<Ctx | null>(null);

  const patch = useCallback((id: string, next: Partial<StepView>) => setSteps((list) => list.map((s) => (s.id === id ? { ...s, ...next } : s))), []);

  const ensureChain = useCallback(
    async (target: number) => {
      const current = wagmiConfig.state.chainId ?? walletChain;
      if (current !== target) await switchChain(wagmiConfig, { chainId: target });
    },
    [walletChain],
  );

  const waitFor = useCallback(async (id: string, done: (t: ServerTransfer) => boolean): Promise<ServerTransfer> => {
    for (;;) {
      const t = await api.get(id).catch(() => null);
      if (t) {
        setTransfer(t);
        if (done(t)) return t;
      }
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
    });
  }, []);

  const run = useCallback(async () => {
    const c = ctx.current;
    if (!c || !address || running.current) return;
    running.current = true;
    setPhase("running");
    setError(null);
    const { route, local } = c;
    const lane = LANE_INFO[local.lane];
    const wallet = connector?.name ?? "your wallet";
    let currentStep = "";
    try {
      // 1. The router's steps on the source chain (approve, deposit), unless the deposit already went out.
      if (route && !local.sourceTx) {
        for (const step of route.steps) {
          if (local.doneSteps.includes(step.id) || !step.tx) continue;
          currentStep = step.id;
          patch(step.id, { state: "active", note: `Confirm in ${wallet}`, startedAt: Date.now() });
          await ensureChain(step.chainId);
          const hash = await sendTransaction(wagmiConfig, { to: step.tx.to, data: step.tx.data, value: BigInt(step.tx.value || "0"), chainId: step.chainId });
          patch(step.id, { state: "progress", tx: hash, note: undefined, startedAt: Date.now() });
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
          local.doneSteps.push(step.id);
          await saveLocal(local);
          patch(step.id, { state: "done" });
        }
      }
      currentStep = "fill";
      setTransfer(await ensureRecorded(local));

      // 2. Relay fills on the lane chain.
      patch("fill", { state: "progress", startedAt: Date.now() });
      const filled = await waitFor(local.id, (t) => t.state !== "started");
      if (filled.state === "refunded") {
        patch("fill", { state: "failed", note: `Relay refunded you on ${findChain(local.fromChainId)?.name}`, tx: filled.tx.refund ?? undefined });
        setPhase("refunded");
        await saveLocal({ ...local, state: "refunded" });
        return;
      }
      patch("fill", { state: "done", tx: filled.tx.fill ?? undefined, note: `${formatAmount(Number(formatUnits(BigInt(filled.wqieArrived ?? "0"), 18)))} WQIE arrived` });
      await saveLocal({ ...local, state: "filled" });

      if (!filled.tx.burn) {
        // 3. Gas for the burn: the router's top-up, the user's own, or the fee cover.
        currentStep = "cover";
        const client = readClient(lane.chainId);
        const need = ((await client.getGasPrice()) * lane.burnGas * 6n) / 5n;
        let balance = await client.getBalance({ address });
        if (balance >= need) patch("cover", { state: "skipped", note: route?.gasTopup ? "Came with Relay's fill" : "You have it" });
        else {
          patch("cover", { state: "progress", note: "We cover this network fee", startedAt: Date.now() });
          await api.drip(local.id).catch((e: Error) => patch("cover", { note: e.message }));
          const until = Date.now() + COVER_TIMEOUT_MS;
          while (balance < need && Date.now() < until) {
            await sleep(POLL_MS);
            balance = await client.getBalance({ address });
          }
          if (balance < need) throw new Error(COPY.noSourceGas(formatAmount(Number(formatUnits(need, 18))), chainById(lane.chainId).native.symbol, lane.name));
          patch("cover", { state: "done" });
        }

        // 4. The burn: exactly what this transfer brought, checked against a fresh balance and a fresh lane.
        currentStep = "burn";
        const lanes = await api.lanes();
        if (local.lane === "bsc" && lanes.bsc.paused) throw new Error(COPY.lanePaused(lane.name));
        const arrived = BigInt(filled.wqieArrived ?? "0");
        const held = await client.readContract({ address: LANE_ADDR[local.lane].wqie, abi: erc20Abi, functionName: "balanceOf", args: [address] });
        const amount = arrived < held ? arrived : held;
        if (amount <= 0n) throw new Error("No WQIE from this transfer is in your wallet");
        patch("burn", { state: "active", note: `Confirm in ${wallet}`, label: `Burn ${formatAmount(Number(formatUnits(amount, 18)))} WQIE on ${lane.name} for QIE`, startedAt: Date.now() });
        await ensureChain(lane.chainId);
        await client.simulateContract({ account: address, address: LANE_ADDR[local.lane].bridge, abi: qieBridgeV1Abi, functionName: "burn", args: [amount] });
        const burnTx = await writeContract(wagmiConfig, { address: LANE_ADDR[local.lane].bridge, abi: qieBridgeV1Abi, functionName: "burn", args: [amount], chainId: lane.chainId });
        patch("burn", { state: "progress", tx: burnTx, note: undefined, startedAt: Date.now() });
        local.burnTx = burnTx;
        await saveLocal({ ...local, state: "burning" });
        await client.waitForTransactionReceipt({ hash: burnTx });
        await api.reportBurn(local.id, burnTx);
        patch("burn", { state: "done" });
      } else {
        patch("cover", { state: "skipped" });
        patch("burn", { state: "done", tx: filled.tx.burn });
      }

      // 5. QIE's bridge pays native QIE at the same address on QIE.
      currentStep = "release";
      patch("release", { state: "progress", startedAt: Date.now() });
      const done = await waitFor(local.id, (t) => t.state === "done");
      patch("release", { state: "done", tx: done.tx.release ?? undefined, note: `${formatAmount(Number(formatUnits(BigInt(done.releasedQie ?? "0"), 18)))} QIE arrived` });
      await saveLocal({ ...local, state: "done" });
      setPhase("done");
    } catch (e) {
      const message = isRejection(e) ? `You declined in ${wallet}` : reason(e);
      if (currentStep) patch(currentStep, { state: "failed", note: message });
      setError(message);
      setPhase("failed");
    } finally {
      running.current = false;
    }
  }, [address, connector, ensureChain, ensureRecorded, patch, waitFor]);

  /** Start a new transfer for this route. */
  const start = useCallback(
    (route: Route, from: Token, amountText: string, rawAmount: bigint) => {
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
        state: "signing",
      };
      ctx.current = { route, from, amount: amountText, local };
      setSteps(initialSteps(route, from, amountText));
      void run();
    },
    [address, run],
  );

  /** Continue a saved transfer (after a reload or a closed modal) from where the server says it is. */
  const resume = useCallback(
    (local: LocalTransfer) => {
      const amount = formatAmount(Number(formatUnits(BigInt(local.fromAmount), local.fromDecimals)));
      ctx.current = { route: null, from: null, amount, local };
      setSteps([
        { id: "deposit", label: stepLabel("deposit", local.fromSymbol, local.fromChainId, amount), chainId: local.fromChainId, who: "you", state: local.sourceTx ? "done" : "failed", tx: local.sourceTx },
        ...laterSteps(local.lane, 30),
      ]);
      void run();
    },
    [run],
  );

  /** Resume at the step that failed (a decline, a revert, a timeout). */
  const retry = useCallback(() => {
    setSteps((list) => list.map((s) => (s.state === "failed" ? { ...s, state: "preview", note: undefined } : s)));
    void run();
  }, [run]);

  const reset = useCallback(() => {
    ctx.current = null;
    setSteps([]);
    setPhase("review");
    setError(null);
    setTransfer(null);
  }, []);

  return { steps, phase, error, transfer, start, resume, retry, reset };
}
