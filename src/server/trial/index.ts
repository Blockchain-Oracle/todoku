import { and, count, eq, gte } from "drizzle-orm";
import { type Address, type Hex, encodeFunctionData, getAddress } from "viem";

import { TRIAL } from "@/config/constants";
import { serverEnv } from "@/config/env";
import { ngNetworkForPhone } from "@/config/services";
import { todokuEscrowAbi } from "@/lib/abi/escrow";
import { isValidNgPhone, normalizeNgPhone } from "@/lib/phone";
import { publicClient } from "@/server/chain/client";
import { ingestTransaction } from "@/server/chain/escrow-events";
import { laneAddress, sendOperatorTx } from "@/server/chain/operator";
import { identifierHash } from "@/server/crypto/pii";
import { db } from "@/server/db/client";
import { chainTxs, trials } from "@/server/db/schema";
import { demoLine } from "@/server/demo-line";
import { enqueueTelegramOps } from "@/server/jobs/queues";
import { transitionOrder } from "@/server/orders/transition";
import { createQuote } from "@/server/orders/service";
import { deploymentTestMode } from "@/server/providers/test-mode";

/**
 * Your first bill is on us (S3, Abu 29 Nov: "an account that works even if they don't fund it").
 *
 * A signed-in person with no QIE gets one ₦100 airtime bill paid for them: Todoku's welcome wallet pays it into the
 * escrow exactly like any payer (payWithQIE), and the person owns the order (history, receipt, Telegram). Delivered
 * → the escrow releases to Todoku's treasury; failed → the escrow refunds the welcome wallet. A real mainnet order.
 * In Test mode it goes to the demo line (VTpass's test line); live, to the demo line or the person's own number.
 * Limits: once per person, device and number; `TRIAL.perIpPerDay` per internet address; `TRIAL.perDay` overall.
 */

export class TrialError extends Error {
  constructor(
    readonly code: "not_open" | "used" | "busy_today" | "busy_ip" | "bad_request" | "paused",
    message: string,
  ) {
    super(message);
  }
}

export interface TrialStatus {
  open: boolean;
  used: boolean;
  orderId: string | null;
  testMode: boolean;
  amountLocal: number;
  /** Live mode: the person may send it to their own Nigerian number instead of the demo line. */
  ownNumber: boolean;
  demoLine: { network: string; last4: string } | null;
}

function welcomeConfigured(): boolean {
  const env = serverEnv();
  return Boolean(env.WELCOME_KEY && env.ESCROW_ADDRESS && demoLine());
}

/** One free bill's worth plus its gas, rounded up: ₦100 is about 0.42 QIE today. */
const ONE_TRIAL_WEI = 10n ** 18n;
const FUNDED_TTL_MS = 60_000;
/**
 * When free bills are paid from the operator's own wallet (WELCOME_KEY set to the operator key), that wallet keeps
 * this much for what only it does: releases, refunds and bill-address payments. Free bills stop before it.
 */
const OPERATOR_RESERVE_WEI = 2n * 10n ** 18n;
let funded: { at: number; ok: boolean } | null = null;

function reserveWei(): bigint {
  // The web app holds the welcome key but not always the operator key (releases and refunds are signed by the
  // worker). Without it there's no telling whether the two wallets are one, so keep the reserve: a free bill refused
  // a little early is fine, the operator running out of gas for releases is not.
  let operator: Address;
  try {
    operator = laneAddress("operator");
  } catch {
    return OPERATOR_RESERVE_WEI;
  }
  return laneAddress("welcome") === operator ? OPERATOR_RESERVE_WEI : 0n;
}

/**
 * Whether the welcome wallet can pay for a free bill right now (read at most once a minute). The app only offers
 * "your first bill is on us" while this holds, so nobody is promised a bill that would be refused as "paused".
 */
async function welcomeFunded(): Promise<boolean> {
  if (funded && Date.now() - funded.at < FUNDED_TTL_MS) return funded.ok;
  try {
    const balance = await publicClient().getBalance({ address: laneAddress("welcome") });
    funded = { at: Date.now(), ok: balance >= ONE_TRIAL_WEI + TRIAL.lowFloatWei / 20n + reserveWei() };
  } catch {
    // The RPC didn't answer: keep the last answer, or say open (startTrial checks the balance again anyway).
    funded = { at: Date.now(), ok: funded?.ok ?? true };
  }
  return funded.ok;
}

export async function trialStatus(owner: string | null): Promise<TrialStatus> {
  const line = demoLine();
  const testMode = deploymentTestMode();
  const [row] = owner ? await db().select().from(trials).where(eq(trials.owner, owner.toLowerCase())).limit(1) : [];
  const dayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const [today] = await db().select({ n: count() }).from(trials).where(gte(trials.createdAt, dayAgo));
  return {
    open: welcomeConfigured() && (today?.n ?? 0) < TRIAL.perDay && (await welcomeFunded()),
    used: Boolean(row),
    orderId: row?.orderId ?? null,
    testMode,
    amountLocal: TRIAL.amountLocal,
    ownNumber: !testMode,
    demoLine: line ? { network: line.service.shortName, last4: line.number.slice(-4) } : null,
  };
}

/**
 * Claims run one at a time in this process: the daily and per-address counts, the wallet's balance (and the operator's
 * reserve) are read after the previous claim has paid, so a burst from a judging room can't overshoot any of them.
 */
let trialQueue: Promise<unknown> = Promise.resolve();

export function startTrial(input: { owner: Address; ip: string | null; deviceId: string | null; recipient?: string }): Promise<{ orderId: string }> {
  const run = trialQueue.then(() => claimTrial(input));
  trialQueue = run.catch(() => undefined);
  return run;
}

async function claimTrial(input: { owner: Address; ip: string | null; deviceId: string | null; recipient?: string }): Promise<{ orderId: string }> {
  if (!welcomeConfigured()) throw new TrialError("not_open", "Free bills open shortly");
  const owner = input.owner.toLowerCase();

  const [used] = await db().select({ orderId: trials.orderId }).from(trials).where(eq(trials.owner, owner)).limit(1);
  if (used) throw new TrialError("used", "Your free bill is used");
  if (input.deviceId) {
    const [device] = await db().select({ owner: trials.owner }).from(trials).where(eq(trials.deviceId, input.deviceId)).limit(1);
    if (device) throw new TrialError("used", "This device already had its free bill");
  }
  const dayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const [today] = await db().select({ n: count() }).from(trials).where(gte(trials.createdAt, dayAgo));
  if ((today?.n ?? 0) >= TRIAL.perDay) throw new TrialError("busy_today", "Free bills are used up for today");
  if (input.ip) {
    const [fromIp] = await db().select({ n: count() }).from(trials).where(and(eq(trials.ip, input.ip), gte(trials.createdAt, dayAgo)));
    if ((fromIp?.n ?? 0) >= TRIAL.perIpPerDay) throw new TrialError("busy_ip", "Free bills from this network are used up for today");
  }

  // Where it goes: the demo line, or (live only) the person's own number.
  const testMode = deploymentTestMode();
  const own = !testMode && input.recipient ? normalizeNgPhone(input.recipient) : null;
  if (own && !isValidNgPhone(own)) throw new TrialError("bad_request", "Enter a valid Nigerian mobile number");
  const network = own ? ngNetworkForPhone(own) : null;
  if (own && !network) throw new TrialError("bad_request", "Pick a number on MTN, Airtel, Glo or T2");
  const phoneHash = own ? identifierHash(own) : null;

  const welcome = laneAddress("welcome");
  const quote = await createQuote(
    own
      ? {
          surface: "web",
          serviceId: `ng-airtime-${network}`,
          recipient: own,
          amountLocal: TRIAL.amountLocal,
          payer: welcome,
          asset: "QIE",
          confirmRepeat: true,
          onBehalf: { owner: input.owner, trial: true },
        }
      : {
          surface: "demo_line",
          serviceId: "",
          payer: welcome,
          asset: "QIE",
          onBehalf: { owner: input.owner, trial: true },
        },
  );

  // Enough in the welcome wallet? If not, refuse cleanly and tell ops (the order just expires unpaid).
  const value = BigInt(quote.maxQieWei ?? "0");
  const balance = await publicClient().getBalance({ address: welcome });
  if (balance < value + TRIAL.lowFloatWei / 20n + reserveWei()) {
    await enqueueTelegramOps({ kind: "float_low", detail: `Welcome wallet ${welcome} is too low for free bills (${Number(balance) / 1e18} QIE)` }).catch(() => undefined);
    throw new TrialError("paused", "Free bills are paused for a moment");
  }

  try {
    await db().insert(trials).values({ owner, orderId: quote.orderId, phoneHash, ip: input.ip, deviceId: input.deviceId });
  } catch {
    throw new TrialError("used", "Your free bill is used");
  }

  try {
    const sent = await sendOperatorTx({
      lane: "welcome",
      purpose: "trial_pay",
      refId: quote.orderId,
      to: getAddress(quote.escrow),
      value,
      data: encodeFunctionData({
        abi: todokuEscrowAbi,
        functionName: "payWithQIE",
        args: [
          { payer: getAddress(quote.payer), orderIds: [quote.chainOrderId], amounts: [BigInt(quote.amountQusdc)], expiry: BigInt(quote.expiry) },
          quote.signature,
        ],
      }),
    });
    if (sent.txHash) {
      const txHash = sent.txHash as Hex;
      await transitionOrder({ orderId: quote.orderId, from: ["quoted"], to: "awaiting_payment", actor: "trial", detail: { txHash } });
      await ingestTransaction(txHash, quote.escrow).catch(() => "pending");
    }
  } catch (error) {
    console.error(`[trial] pay ${quote.orderId} failed`, error);
    // Signed already? Then it may still land (the signer rebroadcasts after a timeout): keep the claim and show the order.
    const [signed] = await db().select({ id: chainTxs.id }).from(chainTxs).where(and(eq(chainTxs.purpose, "trial_pay"), eq(chainTxs.refId, quote.orderId))).limit(1);
    if (signed) return { orderId: quote.orderId };
    // Nothing was signed: give the person their free bill back.
    await db().delete(trials).where(eq(trials.owner, owner));
    throw new TrialError("paused", "Free bills are paused for a moment");
  }

  if (balance - value < TRIAL.lowFloatWei) {
    await enqueueTelegramOps({ kind: "float_low", detail: `Welcome wallet ${welcome} is low: ${Number(balance - value) / 1e18} QIE left for free bills` }).catch(() => undefined);
  }
  return { orderId: quote.orderId };
}
