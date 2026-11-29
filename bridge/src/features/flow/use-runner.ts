"use client";

import { sendTransaction, switchChain, writeContract } from "wagmi/actions";
import { useCallback, useRef, useState } from "react";
import { BaseError, erc20Abi, formatUnits, UserRejectedRequestError } from "viem";
import { useConnection } from "wagmi";

import { COPY } from "@/config/copy";
import { chainById, findChain } from "@/engine/chains";
import { qieBridgeV1Abi } from "@/engine/lanes";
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
 * resumes there. Nothing here holds funds: every leg pays the user's own address.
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
const BURN_ABI = [...qieBridgeV1Abi];

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function isRejection(error: unknown): boolean {
  return error instanceof BaseError ? Boolean(error.walk((e) => e instanceof UserRejectedRequestError)) : (error as { code?: number })?.code === 4001;
}

function reason(error: unknown): string {
  if (error instanceof BaseError) return error.shortMessage;
  return error instanceof Error ? error.message.split("\n")[0] : String(error);
}

function stepLabel(id: string, from: Token, amount: string): string {
  const chain = findChain(from.chainId)?.name ?? "";
  if (id.startsWith("approve")) return `Allow ${from.symbol} on ${chain}`;
  if (id.startsWith("deposit")) return `Send ${amount} ${from.symbol} on ${chain}`;
  return `Sign on ${chain}`;
}

export function initialSteps(route: Route, from: Token, amount: string): StepView[] {
  const lane = LANE_INFO[route.lane];
  return [
    ...route.steps.map((s) => ({ id: s.id, label: stepLabel(s.id, from, amount), chainId: s.chainId, who: "you" as const, state: "preview" as StepState })),
    { id: "fill", label: `Relay delivers WQIE on ${lane.name}`, chainId: lane.chainId, who: "wait", state: "preview", etaSeconds: Math.max(5, route.etaSeconds - lane.medianSeconds) },
    { id: "cover", label: `Network fee on ${lane.name}`, chainId: lane.chainId, who: "wait", state: "preview" },
    { id: "burn", label: `Burn WQIE on ${lane.name} for QIE`, chainId: lane.chainId, who: "you", state: "preview" },
    { id: "release", label: "QIE's bridge pays QIE on QIE", chainId: 1990, who: "wait", state: "preview", etaSeconds: lane.medianSeconds },
  ];
}

export function useRunner() {
  const { address, chainId: walletChain, connector } = useConnection();
  const [steps, setSteps] = useState<StepView[]>([]);
  const [phase, setPhase] = useState<Phase>("review");
  const [error, setError] = useState<string | null>(null);
  const [transfer, setTransfer] = useState<ServerTransfer | null>(null);
  const running = useRef(false);
  const ctx = useRef<{ route: Route; from: Token; amount: string; local: LocalTransfer } | null>(null);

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

  const run = useCallback(async () => {
    const c = ctx.current;
    if (!c || !address || running.current) return;
    running.current = true;
    setPhase("running");
    setError(null);
    const { route, from, local } = c;
    const lane = LANE_INFO[route.lane];
    const wallet = connector?.name ?? "your wallet";
    let currentStep = "";
    try {
      // 1. The router's steps on the source chain (approve, deposit).
      for (const step of route.steps) {
        if (local.doneSteps.includes(step.id) || !step.tx) continue;
        currentStep = step.id;
        patch(step.id, { state: "active", note: `Confirm in ${wallet}`, startedAt: Date.now() });
        await ensureChain(step.chainId);
        const hash = await sendTransaction(wagmiConfig, { to: step.tx.to, data: step.tx.data, value: BigInt(step.tx.value || "0"), chainId: step.chainId });
        patch(step.id, { state: "progress", tx: hash, note: undefined });
        if (step.id.startsWith("deposit") || step === route.steps.at(-1)) {
          local.sourceTx = hash;
          await saveLocal({ ...local, state: "started" });
          const created = await api.create({
            id: local.id,
            user: address,
            from: { chainId: from.chainId, token: from.address, symbol: from.symbol, decimals: from.decimals, amount: local.fromAmount, usd: route.usdIn },
            router: route.router,
            lane: route.lane,
            requestId: route.requestId,
            quotedQie: route.qieOut.toString(),
            minQie: route.qieOutMin.toString(),
            sourceTx: hash,
          }).catch(async () => {
            // The node may not have the tx yet: wait for the receipt, then record.
            await readClient(step.chainId).waitForTransactionReceipt({ hash });
            return api.create({ id: local.id, user: address, from: { chainId: from.chainId, token: from.address, symbol: from.symbol, decimals: from.decimals, amount: local.fromAmount, usd: route.usdIn }, router: route.router, lane: route.lane, requestId: route.requestId, quotedQie: route.qieOut.toString(), minQie: route.qieOutMin.toString(), sourceTx: hash });
          });
          setTransfer(created);
        }
        await readClient(step.chainId).waitForTransactionReceipt({ hash });
        local.doneSteps.push(step.id);
        await saveLocal(local);
        patch(step.id, { state: "done" });
      }

      // 2. Relay fills on the lane chain.
      currentStep = "fill";
      patch("fill", { state: "progress", startedAt: Date.now() });
      const filled = await waitFor(local.id, (t) => t.state !== "started");
      if (filled.state === "refunded") {
        patch("fill", { state: "failed", note: `Relay refunded you on ${findChain(from.chainId)?.name}`, tx: filled.tx.refund ?? undefined });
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
        if (balance >= need) patch("cover", { state: "skipped", note: route.gasTopup ? "Came with Relay's fill" : "You have it" });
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
        if (route.lane === "bsc" && lanes.bsc.paused) throw new Error(COPY.lanePaused(lane.name));
        const arrived = BigInt(filled.wqieArrived ?? "0");
        const wqie = route.lane === "bsc" ? "0x775AcF0Fae2B97789eA58e775789925ADE06b867" : "0xAC8d365ECc9074a679f75B3E6b2bbF303e466728";
        const held = await client.readContract({ address: wqie, abi: erc20Abi, functionName: "balanceOf", args: [address] });
        const amount = arrived < held ? arrived : held;
        if (amount <= 0n) throw new Error("No WQIE from this transfer is in your wallet");
        const bridge = route.lane === "bsc" ? "0x5A9808d92a3EC9Cc20CF3f11243Ba64ADCd281Bc" : "0x81281e05F7Ad0e699CcF26b0aA7A1D17EF421CA7";
        patch("burn", { state: "active", note: `Confirm in ${wallet}`, label: `Burn ${formatAmount(Number(formatUnits(amount, 18)))} WQIE on ${lane.name} for QIE`, startedAt: Date.now() });
        await ensureChain(lane.chainId);
        await client.simulateContract({ account: address, address: bridge, abi: BURN_ABI, functionName: "burn", args: [amount] });
        const burnTx = await writeContract(wagmiConfig, { address: bridge, abi: BURN_ABI, functionName: "burn", args: [amount], chainId: lane.chainId });
        patch("burn", { state: "progress", tx: burnTx, note: undefined });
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
  }, [address, connector, ensureChain, patch, waitFor]);

  /** Start a new transfer for this route. */
  const start = useCallback(
    (route: Route, from: Token, amountText: string, rawAmount: bigint) => {
      if (!address) return;
      const local: LocalTransfer = {
        id: newTransferId(),
        createdAt: Date.now(),
        user: address,
        fromChainId: from.chainId,
        fromSymbol: from.symbol,
        fromAmount: rawAmount.toString(),
        fromDecimals: from.decimals,
        fromLogo: from.logo,
        lane: route.lane,
        quotedQie: route.qieOut.toString(),
        doneSteps: [],
        state: "signing",
      };
      ctx.current = { route, from, amount: amountText, local };
      setSteps(initialSteps(route, from, amountText));
      void run();
    },
    [address, run],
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

  return { steps, phase, error, transfer, start, retry, reset, transferId: ctx.current?.local.id ?? null };
}
