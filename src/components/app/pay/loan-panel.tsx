"use client";

/* eslint-disable @next/next/no-img-element -- small local logos */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Check, ChevronRight, Clock3 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { type Abi, type Address, type Hex, type TransactionReceipt, encodeFunctionData, getAddress, parseEventLogs } from "viem";
import { usePublicClient } from "wagmi";

import { Button } from "@/components/ui/button";
import { FormError } from "@/components/ui/form-error";
import { Gauge } from "@/components/ui/gauge";
import { Skeleton } from "@/components/ui/skeleton";
import { Stepper, StepperIndicator, StepperItem, StepperSeparator, StepperTitle, StepperTrigger } from "@/components/ui/stepper";
import { QIE_CONTRACTS } from "@/config/chain";
import { LOAN } from "@/config/constants";
import { useConnection } from "@/hooks/use-connection";
import { useTxFlow } from "@/hooks/use-tx-flow";
import { comptrollerAbi, lendErrorCopy, qTokenAbi, wqieAbi } from "@/lib/abi/qielend";
import { formatToken } from "@/lib/format";
import { appChain, isTestnet, qieSymbol, qusdcSymbol } from "@/lib/network";
import { loanQuery } from "@/lib/query-keys";
import type { LoanPlan, LoanStepId } from "@/server/lend";

import { LoadError } from "../load-error";
import { StepStatus } from "../step-status";

/**
 * Borrow to pay. Holders who won't sell their QIE borrow the bill's QUSDC on QIELend against it, then pay with
 * that QUSDC as usual. QIELend lends only to the wallet that signs, so the payer signs each step from their own
 * wallet: wrap, approve, supply, use as collateral, borrow. QIELend answers with return codes rather than reverts,
 * so each step is simulated first (the answer must be 0) and its receipt is read for QIELend's own events; a mined
 * transaction that did nothing is an error, not a step done. After every step the plan is asked for again, so a
 * wallet that stopped halfway (or borrowed here before) skips what it already did.
 */

const LEND = {
  comptroller: getAddress(QIE_CONTRACTS.qieLendComptroller),
  qWqie: getAddress(QIE_CONTRACTS.qieLendQWqie),
  qQusdc: getAddress(QIE_CONTRACTS.qieLendQQusdc),
  wqie: getAddress(QIE_CONTRACTS.wqie),
};

const ORDER: LoanStepId[] = ["wrap", "approve", "supply", "collateral", "borrow"];

type Plan = NonNullable<LoanPlan["plan"]>;

const qie = (wei: string) => formatToken(BigInt(wei), 18, 2);
const qusdc = (micro: string) => formatToken(BigInt(micro), 6, 2);

const STEPS: Record<LoanStepId, { label: string; button: (p: Plan) => string }> = {
  wrap: { label: "Wrap", button: (p) => `Wrap ${qie(p.wrapWei)} ${qieSymbol}` },
  approve: { label: "Allow", button: (p) => `Allow ${qie(p.approveWei)} WQIE` },
  supply: { label: "Supply", button: (p) => `Supply ${qie(p.supplyWei)} WQIE` },
  collateral: { label: "Collateral", button: () => "Use WQIE as collateral" },
  borrow: { label: "Borrow", button: (p) => `Borrow ${qusdc(p.borrowQusdc)} ${qusdcSymbol}` },
};

/** Null when QIELend's events show the step happened; otherwise the words to show (nothing moved). */
function lendOutcome(receipt: TransactionReceipt, market: Address, abi: Abi, wanted: string, who: Address): string | null {
  const logs = receipt.logs.filter((log) => getAddress(log.address) === market);
  const events = parseEventLogs({ abi, logs }) as { eventName: string; args: Record<string, unknown> }[];
  const failure = events.find((e) => e.eventName === "Failure");
  if (failure) return lendErrorCopy(Number(failure.args.code));
  const done = events.some((e) => {
    if (e.eventName !== wanted) return false;
    const actor = (e.args.borrower ?? e.args.minter ?? e.args.account) as Address | undefined;
    return !actor || getAddress(actor) === who;
  });
  return done ? null : "QIELend didn’t confirm this step. Nothing moved; try again.";
}

/** "QUSDC is short in this wallet: borrow it on QIELend" (C11 entry). Hidden off mainnet and when QIELend can't fund it. */
export function LoanEntry({ needQusdc, disabled, onOpen }: { needQusdc: bigint | undefined; disabled: boolean; onOpen: () => void }) {
  const { address } = useConnection();
  const query = useQuery(loanQuery(address, needQusdc, !isTestnet));
  const p = query.data;
  if (!p?.available || !p.needed || !p.plan || !p.market || p.blocker?.code === "pool_low") return null;
  return (
    <button
      type="button"
      onClick={onOpen}
      disabled={disabled}
      className="flex w-full items-center gap-3 rounded-[20px] border border-border p-3 text-left transition-colors hover:bg-muted disabled:pointer-events-none disabled:opacity-50"
    >
      <img src="/logos/qielend.png" width={32} height={32} decoding="async" alt="" className="size-8 shrink-0 rounded-full bg-white object-contain" />
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold">Pay with a QIE-backed loan</span>
        <span className="amount block truncate text-xs text-muted-foreground">
          Keep your {qieSymbol} · {p.market.borrowAprPct.toFixed(1)}% a year on QIELend
        </span>
      </span>
      <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
    </button>
  );
}

export function LoanPanel({
  needQusdc,
  onBorrowed,
  onBack,
  onBusyChange,
}: {
  needQusdc: bigint;
  /** True while a step is with the wallet or on its way to QIE: the sheet must not close then. */
  onBusyChange?: (busy: boolean) => void;
  /** The borrow landed: pay with QUSDC now. Null when the wallet already holds enough (the hash isn't known here). */
  onBorrowed: (borrowTx: Hex | null) => void;
  onBack: () => void;
}) {
  const { address } = useConnection();
  const client = usePublicClient({ chainId: appChain.id });
  const queryClient = useQueryClient();
  const flow = useTxFlow();
  const query = useQuery(loanQuery(address, needQusdc, true));
  const p = query.data;
  // The steps as first planned, so finished ones stay in the stepper with a tick.
  const [firstSteps, setFirstSteps] = useState<LoanStepId[] | null>(null);
  if (firstSteps === null && p?.plan) setFirstSteps(p.plan.steps);
  // The step last sent, so one the wallet sent but whose receipt couldn't be read is waited out, never offered again.
  const lastSent = useRef<{ step: LoanStepId; check?: (r: TransactionReceipt) => string | null } | null>(null);
  const waiting = flow.unconfirmed !== null;

  /** Re-reads the plan until it describes the chain at or after `minedAt` (another RPC node may be a block behind). */
  const replan = async (minedAt: bigint) => {
    for (let i = 0; i < 8; i++) {
      const next = await query.refetch();
      if (!next.data || BigInt(next.data.blockNumber) >= minedAt) return;
      await new Promise((resolve) => setTimeout(resolve, 1_500));
    }
  };

  const finished = async (step: LoanStepId, hash: Hex, minedAt: bigint) => {
    void queryClient.invalidateQueries({ queryKey: ["balance"] });
    void queryClient.invalidateQueries({ queryKey: ["readContract"] });
    if (step === "borrow") onBorrowed(hash);
    else await replan(minedAt);
  };

  // A step the wallet sent but whose receipt couldn't be read: keep waiting for it (the button stays off), then go on.
  useEffect(() => {
    const hash = flow.unconfirmed;
    const sent = lastSent.current;
    if (!hash || !sent || !client) return;
    let gone = false;
    client
      .waitForTransactionReceipt({ hash, pollingInterval: 2_000, timeout: 10 * 60_000 })
      .then(async (receipt) => {
        if (gone) return;
        flow.reset();
        const problem = receipt.status !== "success" ? "The network refused this step. Nothing moved." : (sent.check?.(receipt) ?? null);
        if (problem) await query.refetch();
        else await finished(sent.step, hash, receipt.blockNumber);
      })
      .catch(async () => {
        // Still nowhere after ten minutes: show the plan as the chain has it; a still-pending transaction blocks the next step.
        if (gone) return;
        flow.reset();
        await query.refetch();
      });
    return () => {
      gone = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once per unconfirmed hash
  }, [flow.unconfirmed, client]);

  useEffect(() => {
    onBusyChange?.(flow.busy || waiting);
  }, [flow.busy, waiting, onBusyChange]);
  useEffect(() => () => onBusyChange?.(false), [onBusyChange]);

  const back = (
    <button
      type="button"
      onClick={onBack}
      disabled={flow.busy || waiting}
      className="-ml-1 inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-muted-foreground transition-colors hover:text-foreground disabled:opacity-50"
    >
      <ArrowLeft className="size-4" /> Pay another way
    </button>
  );

  if (query.isPending) {
    return (
      <div className="space-y-3">
        {back}
        <Skeleton className="h-52 w-full rounded-[26px]" />
        <Skeleton className="h-36 w-full rounded-[20px]" />
      </div>
    );
  }
  if (query.isError || !p) {
    return (
      <div className="space-y-3">
        {back}
        <LoadError onRetry={() => void query.refetch()} retrying={query.isFetching}>
          Couldn’t read QIELend just now.
        </LoadError>
      </div>
    );
  }
  if (!p.available || !p.market) {
    return (
      <div className="space-y-3">
        {back}
        <FormError>{p.reason === "paused" ? "QIELend has paused borrowing." : "QIELend isn’t answering. Pay another way for now."}</FormError>
      </div>
    );
  }
  if (!p.needed || !p.plan) {
    return (
      <div className="space-y-3">
        {back}
        <p role="status" className="flex items-center gap-2 px-1 text-sm font-semibold text-success-ink">
          <Check className="size-4" /> You hold enough {qusdcSymbol} now.
        </p>
        <Button size="lg" className="w-full" onClick={() => onBorrowed(null)}>
          {`Pay with ${qusdcSymbol}`}
        </Button>
      </div>
    );
  }

  const plan = p.plan;
  const market = p.market;
  const current = plan.steps[0]!;
  const listed = ORDER.filter((id) => (firstSteps ?? []).includes(id) || plan.steps.includes(id));
  const supplied = BigInt(p.account?.suppliedWqieWei ?? "0");
  const feedHours = market.feedAgeSeconds / 3600;

  const run = async () => {
    if (!client || !address || waiting) return;
    const supply = BigInt(plan.supplyWei);
    const borrow = BigInt(plan.borrowQusdc);
    const spec =
      current === "wrap"
        ? { tx: { to: LEND.wqie, data: encodeFunctionData({ abi: wqieAbi, functionName: "deposit" }), value: BigInt(plan.wrapWei) }, precheck: undefined, check: undefined }
        : current === "approve"
          ? {
              tx: { to: LEND.wqie, data: encodeFunctionData({ abi: wqieAbi, functionName: "approve", args: [LEND.qWqie, BigInt(plan.approveWei)] }) },
              precheck: undefined,
              check: undefined,
            }
          : current === "supply"
            ? {
                tx: { to: LEND.qWqie, data: encodeFunctionData({ abi: qTokenAbi, functionName: "mint", args: [supply] }) },
                precheck: async () => {
                  const { result } = await client.simulateContract({ account: address, address: LEND.qWqie, abi: qTokenAbi, functionName: "mint", args: [supply] });
                  return result === 0n ? null : lendErrorCopy(Number(result));
                },
                check: (r: TransactionReceipt) => lendOutcome(r, LEND.qWqie, qTokenAbi, "Mint", address),
              }
            : current === "collateral"
              ? {
                  tx: { to: LEND.comptroller, data: encodeFunctionData({ abi: comptrollerAbi, functionName: "enterMarkets", args: [[LEND.qWqie]] }) },
                  precheck: async () => {
                    const { result } = await client.simulateContract({ account: address, address: LEND.comptroller, abi: comptrollerAbi, functionName: "enterMarkets", args: [[LEND.qWqie]] });
                    return result[0] === 0n ? null : lendErrorCopy(Number(result[0]));
                  },
                  check: (r: TransactionReceipt) => lendOutcome(r, LEND.comptroller, comptrollerAbi, "MarketEntered", address),
                }
              : {
                  tx: { to: LEND.qQusdc, data: encodeFunctionData({ abi: qTokenAbi, functionName: "borrow", args: [borrow] }) },
                  precheck: async () => {
                    const { result } = await client.simulateContract({ account: address, address: LEND.qQusdc, abi: qTokenAbi, functionName: "borrow", args: [borrow] });
                    return result === 0n ? null : lendErrorCopy(Number(result));
                  },
                  check: (r: TransactionReceipt) => lendOutcome(r, LEND.qQusdc, qTokenAbi, "Borrow", address),
                };

    // Nothing else from this wallet may be waiting on QIE: the plan (and a second borrow) would be wrong.
    const nothingPending = async () => {
      try {
        const [pending, latest] = await Promise.all([
          client.getTransactionCount({ address, blockTag: "pending" }),
          client.getTransactionCount({ address, blockTag: "latest" }),
        ]);
        return pending > latest ? "A transaction from this wallet is still waiting on QIE. Try again once it lands." : null;
      } catch {
        return null;
      }
    };
    let minedAt = 0n;
    const check = (receipt: TransactionReceipt) => {
      minedAt = receipt.blockNumber;
      return spec.check?.(receipt) ?? null;
    };
    lastSent.current = { step: current, check: spec.check };
    const hash = await flow.send(spec.tx, {
      precheck: async () => (await nothingPending()) ?? (await spec.precheck?.()) ?? null,
      check,
    });
    if (hash) await finished(current, hash, minedAt);
    else if (!waiting) await query.refetch();
  };

  const active = listed.indexOf(current) + 1;
  const collateral = BigInt(plan.supplyWei) > 0n ? plan.supplyWei : supplied.toString();

  return (
    <div className="space-y-3">
      {back}

      {/* The numbers C11 asks for: health after borrowing, rate, collateral factor, QUSDC available. */}
      <section className="rounded-[26px] border border-border bg-card p-4">
        <div className="flex items-center gap-3">
          <img src="/logos/qielend.png" width={40} height={40} decoding="async" alt="" className="size-10 shrink-0 rounded-full bg-white object-contain" />
          <div className="min-w-0 flex-1">
            <p className="amount font-semibold tracking-[-0.01em]">
              Borrow {qusdc(plan.borrowQusdc)} {qusdcSymbol}
            </p>
            <p className="amount text-sm text-muted-foreground">
              {qie(collateral)} {qieSymbol} as collateral
            </p>
          </div>
        </div>
        <dl className="mt-4 grid grid-cols-[auto_1fr_1fr] items-center gap-x-4 gap-y-3 border-t border-dashed border-border pt-4">
          <div className="row-span-2 flex flex-col items-center gap-1">
            <HealthGauge value={plan.healthAfter} />
            <dt className="text-xs text-muted-foreground">Health</dt>
          </div>
          <Stat label="Borrow rate" value={`${market.borrowAprPct.toFixed(2)}%`} />
          <Stat label="Collateral factor" value={`${Math.round(market.collateralFactor * 100)}%`} />
          <Stat
            label={`Sells ${qieSymbol} below`}
            value={plan.liquidationQieUsd === null ? "—" : `$${plan.liquidationQieUsd.toFixed(4)}`}
          />
          <Stat label={`${qusdcSymbol} available`} value={qusdc(market.poolQusdc)} />
        </dl>
      </section>

      {p.blocker ? <FormError className="px-1">{p.blocker.message}</FormError> : null}

      {market.stale ? (
        <p className="inline-flex items-center gap-1.5 rounded-full bg-warning px-3 py-1 text-xs font-semibold text-warning-foreground">
          <Clock3 className="size-3.5" />
          {qieSymbol} price feed is {feedHours < 10 ? feedHours.toFixed(1) : Math.round(feedHours)} h old
        </p>
      ) : null}

      {p.blocker ? null : (
        <>
          <Stepper value={active} aria-label="Loan steps" className="px-1 pt-1">
            {listed.map((id, i) => (
              <StepperItem
                key={id}
                step={i + 1}
                completed={!plan.steps.includes(id)}
                loading={flow.busy}
                className="items-start not-last:flex-1"
              >
                <StepperTrigger asChild>
                  <div className="flex flex-col items-center gap-1.5">
                    <StepperIndicator className="data-[state=inactive]:bg-transparent data-[state=inactive]:ring-1 data-[state=inactive]:ring-border data-[state=inactive]:ring-inset data-[state=completed]:bg-success data-[state=completed]:text-success-foreground" />
                    <StepperTitle className="text-xs group-data-[state=inactive]/step:text-muted-foreground">{STEPS[id].label}</StepperTitle>
                  </div>
                </StepperTrigger>
                {i < listed.length - 1 ? (
                  <StepperSeparator className="mx-1 mt-3 bg-border group-data-[state=completed]/step:bg-success" />
                ) : null}
              </StepperItem>
            ))}
          </Stepper>

          {flow.error && !waiting ? <FormError className="px-1">{flow.error}</FormError> : null}

          <Button size="lg" className="w-full" disabled={query.isFetching || waiting} loading={flow.busy || waiting} onClick={() => void run()}>
            {waiting ? "Waiting for QIE to confirm…" : STEPS[current].button(plan)}
          </Button>
          {waiting ? null : <StepStatus step={flow.step} />}
        </>
      )}
    </div>
  );
}

/** Where the gauge's ring is empty and full: health 1 (QIELend may liquidate) to 2.5. */
const GAUGE = { from: 1, to: 2.5 };
const gaugePct = (health: number) => Math.min(100, Math.max(0, ((health - GAUGE.from) / (GAUGE.to - GAUGE.from)) * 100));

/** Health after borrowing on a ring gauge: red under the safety line, amber under 1.8, green above. */
function HealthGauge({ value }: { value: number }) {
  return (
    <div className="relative size-16" role="img" aria-label={`Health after borrowing ${value.toFixed(2)}`}>
      <Gauge
        value={gaugePct(value)}
        size="100%"
        strokeWidth={9}
        gapPercent={4}
        showValue={false}
        primary={{
          0: "var(--color-destructive)",
          [gaugePct(LOAN.minHealth)]: "var(--color-warning-foreground)",
          [gaugePct(1.8)]: "var(--color-success-ink)",
        }}
        secondary="var(--color-muted)"
      />
      <span className="amount absolute inset-0 grid place-items-center text-sm font-semibold">{value.toFixed(2)}</span>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dd className="amount truncate font-semibold">{value}</dd>
      <dt className="truncate text-xs text-muted-foreground">{label}</dt>
    </div>
  );
}
