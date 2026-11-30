import { type Address, erc20Abi, getAddress } from "viem";

import { QIE_CONTRACTS } from "@/config/chain";
import { LOAN } from "@/config/constants";
import { aggregatorAbi, comptrollerAbi, lendOracleAbi, qTokenAbi, wqieAbi } from "@/lib/abi/qielend";
import { publicClient } from "@/server/chain/client";
import { activeNetwork } from "@/server/chain/network";

/**
 * Borrow to pay: what it takes for a wallet to borrow the QUSDC a bill needs on QIELend, keeping its QIE.
 *
 * QIELend can't borrow on someone's behalf, so the payer signs every step from their own wallet: wrap QIE, approve,
 * supply it, enable it as collateral, borrow. This works out which of those are still needed (a returning borrower
 * skips the ones already done), how much QIE to supply so the loan sits at LOAN.targetHealth, and what would stop it.
 * The browser asks again after every step: the chain is the record, not this server.
 *
 * Health is read the way the payer feels it: how far QIE can fall before QIELend may liquidate. QIELend's own
 * cushion (getAccountLiquidity: borrow limit minus everything owed, in every market) after this borrow, over the
 * borrow limit the wallet's QIE gives: a cushion of half that limit is health 2 (QIE can halve), none is health 1.
 * With QIE as the only collateral and QUSDC the only debt this is the usual limit ÷ owed. Compound's own
 * getHypotheticalAccountLiquidity is not used: on the fork it ignored a first borrow (the market isn't entered yet).
 */

export type LoanStepId = "wrap" | "approve" | "supply" | "collateral" | "borrow";

export interface LoanPlan {
  available: boolean;
  /** Why borrowing isn't offered at all: another network, QIELend paused, or the chain not answering. */
  reason: "network" | "paused" | "unreachable" | null;
  /** False when the wallet already holds the QUSDC the bill needs. */
  needed: boolean;
  market: {
    qieUsd: number;
    feedAgeSeconds: number;
    stale: boolean;
    collateralFactor: number;
    borrowAprPct: number;
    poolQusdc: string;
  } | null;
  account: {
    qieWei: string;
    wqieWei: string;
    suppliedWqieWei: string;
    collateralEnabled: boolean;
    borrowedQusdc: string;
    qusdcBalance: string;
  } | null;
  plan: {
    borrowQusdc: string;
    supplyWei: string;
    wrapWei: string;
    approveWei: string;
    healthAfter: number;
    /**
     * The QIE price (USD) at which QIELend may start selling the collateral. Null when no QIE would back the loan
     * (health 0: the wallet can't spare any), so there is no price to name.
     */
    liquidationQieUsd: number | null;
    steps: LoanStepId[];
  } | null;
  /** The block the wallet's state was read at (a browser that just mined a step waits until the plan has caught up). */
  blockNumber: string;
  blocker: { code: "not_enough_qie" | "pool_low" | "unhealthy"; message: string } | null;
}

const WAD = 10n ** 18n;
const A = {
  comptroller: getAddress(QIE_CONTRACTS.qieLendComptroller),
  qWqie: getAddress(QIE_CONTRACTS.qieLendQWqie),
  qQusdc: getAddress(QIE_CONTRACTS.qieLendQQusdc),
  oracle: getAddress(QIE_CONTRACTS.qieLendOracle),
  feed: getAddress(QIE_CONTRACTS.qieUsdtFeed),
  wqie: getAddress(QIE_CONTRACTS.wqie),
  qusdc: getAddress(QIE_CONTRACTS.qusdc),
};

interface Market {
  at: number;
  price: bigint;
  collateralFactor: bigint;
  cash: bigint;
  ratePerBlock: bigint;
  updatedAt: bigint;
  paused: boolean;
}

type LendGlobals = { __todokuLendMarket?: Market };
const globals = globalThis as unknown as LendGlobals;

/** Price, collateral factor, pool, rate and pauses: the same for everyone, so read once every half minute. */
async function market(): Promise<Market> {
  const cached = globals.__todokuLendMarket;
  if (cached && Date.now() - cached.at < LOAN.marketCacheSeconds * 1000) return cached;
  const client = publicClient();
  const [price, listing, cash, ratePerBlock, round, borrowPaused, mintPaused] = await Promise.all([
    client.readContract({ address: A.oracle, abi: lendOracleAbi, functionName: "getUnderlyingPrice", args: [A.qWqie] }),
    client.readContract({ address: A.comptroller, abi: comptrollerAbi, functionName: "markets", args: [A.qWqie] }),
    client.readContract({ address: A.qQusdc, abi: qTokenAbi, functionName: "getCash" }),
    client.readContract({ address: A.qQusdc, abi: qTokenAbi, functionName: "borrowRatePerBlock" }),
    client.readContract({ address: A.feed, abi: aggregatorAbi, functionName: "latestRoundData" }),
    client.readContract({ address: A.comptroller, abi: comptrollerAbi, functionName: "borrowGuardianPaused", args: [A.qQusdc] }),
    client.readContract({ address: A.comptroller, abi: comptrollerAbi, functionName: "mintGuardianPaused", args: [A.qWqie] }),
  ]);
  const next: Market = {
    at: Date.now(),
    price,
    collateralFactor: listing[1],
    cash,
    ratePerBlock,
    updatedAt: round[3],
    paused: borrowPaused || mintPaused || !listing[0],
  };
  globals.__todokuLendMarket = next;
  return next;
}

const qieAmount = new Intl.NumberFormat("en-NG", { maximumFractionDigits: 2 });
const roundUp = (value: bigint, step: bigint) => (value % step === 0n ? value : (value / step + 1n) * step);
const usd = (value1e18: bigint) => Number(value1e18) / 1e18;

const UNAVAILABLE = (reason: LoanPlan["reason"]): LoanPlan => ({
  available: false,
  reason,
  needed: false,
  market: null,
  account: null,
  plan: null,
  blocker: null,
  blockNumber: "0",
});

/** The plan for `payer` to hold `needQusdc` (micro-QUSDC) in their wallet, borrowing the difference. */
export async function loanPlan(payer: Address, needQusdc: bigint): Promise<LoanPlan> {
  if (activeNetwork() !== "mainnet") return UNAVAILABLE("network");
  const client = publicClient();

  let m: Market;
  let blockNumber: bigint;
  let reads: [bigint, bigint, bigint, bigint, bigint, boolean, readonly [bigint, bigint, bigint], bigint, bigint];
  try {
    [m, blockNumber] = await Promise.all([market(), client.getBlockNumber({ cacheTime: 0 })]);
    // One block for every read, so the steps and the numbers describe the same moment.
    const at = { blockNumber };
    reads = await Promise.all([
      client.getBalance({ address: payer, ...at }),
      client.readContract({ address: A.wqie, abi: wqieAbi, functionName: "balanceOf", args: [payer], ...at }),
      client.readContract({ address: A.wqie, abi: wqieAbi, functionName: "allowance", args: [payer, A.qWqie], ...at }),
      client.readContract({ address: A.qWqie, abi: qTokenAbi, functionName: "balanceOf", args: [payer], ...at }),
      client.readContract({ address: A.qWqie, abi: qTokenAbi, functionName: "exchangeRateStored", ...at }),
      client.readContract({ address: A.comptroller, abi: comptrollerAbi, functionName: "checkMembership", args: [payer, A.qWqie], ...at }),
      client.readContract({ address: A.comptroller, abi: comptrollerAbi, functionName: "getAccountLiquidity", args: [payer], ...at }),
      client.readContract({ address: A.qQusdc, abi: qTokenAbi, functionName: "borrowBalanceStored", args: [payer], ...at }),
      client.readContract({ address: A.qusdc, abi: erc20Abi, functionName: "balanceOf", args: [payer], ...at }),
    ]);
  } catch {
    return UNAVAILABLE("unreachable");
  }
  if (m.paused) return UNAVAILABLE("paused");

  const [qieWei, wqieWei, allowance, qTokens, exchangeRate, member, [, liquidity, shortfall], borrowed, qusdcBalance] = reads;
  const suppliedWqie = (qTokens * exchangeRate) / WAD;
  const feedAgeSeconds = Math.max(0, Math.floor(Date.now() / 1000) - Number(m.updatedAt));

  const marketView: NonNullable<LoanPlan["market"]> = {
    qieUsd: usd(m.price),
    feedAgeSeconds,
    stale: feedAgeSeconds > LOAN.staleFeedSeconds,
    collateralFactor: usd(m.collateralFactor),
    borrowAprPct: (Number(m.ratePerBlock) * LOAN.blocksPerYear * 100) / 1e18,
    poolQusdc: m.cash.toString(),
  };
  const accountView: NonNullable<LoanPlan["account"]> = {
    qieWei: qieWei.toString(),
    wqieWei: wqieWei.toString(),
    suppliedWqieWei: suppliedWqie.toString(),
    collateralEnabled: member,
    borrowedQusdc: borrowed.toString(),
    qusdcBalance: qusdcBalance.toString(),
  };

  const short = needQusdc > qusdcBalance ? needQusdc - qusdcBalance : 0n;
  if (short === 0n) {
    return {
      available: true,
      reason: null,
      needed: false,
      market: marketView,
      account: accountView,
      plan: null,
      blocker: null,
      blockNumber: blockNumber.toString(),
    };
  }

  // Everything in USD with 18 decimals; QUSDC is priced at 1 USD by QIELend's oracle.
  const borrow = roundUp((short * BigInt(10_000 + LOAN.borrowBufferBps)) / 10_000n, LOAN.borrowStepMicro);
  const toUsd = (micro: bigint) => micro * 10n ** 12n;
  /** Borrow limit (USD, 1e18) that `wei` of supplied QIE gives: amount × price × collateral factor. */
  const collateralUsd = (wei: bigint) => (wei * m.price * m.collateralFactor) / WAD / WAD;
  const perQie = (m.price * m.collateralFactor) / WAD; // borrow limit per whole QIE
  // QIELend's cushion before supplying more and after this borrow: limit minus everything owed in every market, plus
  // QIE supplied but never enabled as collateral (it counts once the collateral step runs).
  const cushionWithout = liquidity - shortfall + (member ? 0n : collateralUsd(suppliedWqie)) - toUsd(borrow);

  /** Health with `wei` more QIE supplied: 1 / (1 − how far QIE can fall before liquidation). */
  const healthWith = (wei: bigint): number => {
    const qieLimit = collateralUsd(suppliedWqie + wei);
    const cushion = cushionWithout + collateralUsd(wei);
    if (qieLimit - cushion <= 0n) return LOAN.healthCap; // other collateral covers it even if QIE went to zero
    return Math.min(LOAN.healthCap, Number((qieLimit * 10_000n) / (qieLimit - cushion)) / 10_000);
  };
  /** QIE to supply for health `h`: a cushion of (1 − 1/h) of the QIE's borrow limit. */
  const supplyForHealth = (h: number): bigint => {
    const keepBps = BigInt(Math.round((1 - 1 / h) * 10_000));
    const missing = (collateralUsd(suppliedWqie) * keepBps) / 10_000n - cushionWithout;
    if (missing <= 0n || perQie === 0n) return 0n;
    return roundUp((missing * WAD * 10_000n) / (perQie * (10_000n - keepBps)) + 1n, LOAN.supplyStepWei);
  };

  // Within 2% of the target counts as there: Compound rounds supplied amounts down by a few wei, and a top-up of
  // dust would cost three more signatures.
  const wanted = healthWith(0n) >= LOAN.targetHealth * 0.98 ? 0n : supplyForHealth(LOAN.targetHealth);
  // What the wallet can put up: its WQIE, and its QIE less what the network fees need.
  const spare = wqieWei + (qieWei > LOAN.gasReserveWei ? qieWei - LOAN.gasReserveWei : 0n);
  // Short of the target, supply what it can spare; the health that gives is shown, and refused under LOAN.minHealth.
  const supplyWei = wanted <= spare ? wanted : (spare / LOAN.supplyStepWei) * LOAN.supplyStepWei;
  const healthAfter = healthWith(supplyWei);
  // Price ÷ 0 is Infinity, which JSON sends as null: say null on purpose so the browser knows to expect it.
  const liquidationQieUsd = healthAfter > 0 ? usd(m.price) / healthAfter : null;

  const wrapWei = supplyWei > wqieWei ? supplyWei - wqieWei : 0n;
  const steps: LoanStepId[] = [];
  if (wrapWei > 0n) steps.push("wrap");
  if (supplyWei > 0n && allowance < supplyWei) steps.push("approve");
  if (supplyWei > 0n) steps.push("supply");
  if (!member && (supplyWei > 0n || suppliedWqie > 0n)) steps.push("collateral");
  steps.push("borrow");

  let blocker: LoanPlan["blocker"] = null;
  if (m.cash < borrow) {
    blocker = { code: "pool_low", message: "QIELend’s pool doesn’t have enough QUSDC for this right now." };
  } else if (healthAfter < LOAN.minHealth && supplyWei < wanted) {
    const missing = supplyForHealth(LOAN.minHealth) - spare;
    blocker = {
      code: "not_enough_qie",
      message: `A safe loan for this needs about ${qieAmount.format(Number(missing) / 1e18)} more QIE than this wallet can spare after network fees.`,
    };
  } else if (healthAfter < LOAN.minHealth) {
    blocker = { code: "unhealthy", message: "This loan would sit too close to QIELend’s limit. Repay some of what you owe first." };
  }

  return {
    available: true,
    reason: null,
    needed: true,
    market: marketView,
    account: accountView,
    plan: {
      borrowQusdc: borrow.toString(),
      supplyWei: supplyWei.toString(),
      wrapWei: wrapWei.toString(),
      approveWei: supplyWei.toString(),
      healthAfter,
      liquidationQieUsd,
      steps,
    },
    blocker,
    blockNumber: blockNumber.toString(),
  };
}
