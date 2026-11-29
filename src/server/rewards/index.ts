import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { type Address, getAddress, parseEther } from "viem";

import { explorerTxUrl } from "@/config/chain";
import { REWARDS } from "@/config/constants";
import { serverEnv } from "@/config/env";
import { serviceById } from "@/config/services";
import { publicClient } from "@/server/chain/client";
import { activeNetwork } from "@/server/chain/network";
import { laneAddress, sendOperatorTx } from "@/server/chain/operator";
import { db } from "@/server/db/client";
import { orders, rewardPayouts, rewards, wallets } from "@/server/db/schema";
import { isSuspendedAgent, shopIsOpen } from "@/server/agents";
import { identityFor } from "@/server/identity/qie-id";
import { orderById } from "@/server/orders/transition";
import { type RateCurrency, currentRate } from "@/server/rates";
import { localToQieWei, rewardQiePerUsd } from "@/server/rates/qie";

import {
  type RewardTermsSnapshot,
  cashbackLocal,
  commissionLocal,
  referralLocal,
  shopLocal,
  tierFor,
  withinCaps,
} from "./math";
import { ensureRefCode, referrerFor, walletsLinked } from "./referral";

/**
 * Cashback and referral rewards. Earned when an order is released on chain, never before and never
 * on a refund; fixed in QIE at that minute's price; capped per order, per wallet per day and for the whole
 * programme per day; sent from the rewards wallet, all of a wallet's pending rewards in one transfer.
 */

type Kind = "cashback" | "referral" | "shop";
const EARNED: Kind[] = ["cashback", "referral", "shop"];
const LOCK = sql`select pg_advisory_xact_lock(hashtext('todoku:rewards'))`;

/**
 * Earns the rewards of a released order: the payer's cashback, the inviter's share when a referral applies, and the
 * shop's share when the order came through its storefront. All are written in one transaction under the
 * rewards lock, after checking the order is still released, so a reversal can't slip in between and a crash can't
 * leave one without the others. Safe to call any number of times.
 */
export async function accrueRewards(
  orderId: string,
): Promise<{ cashback?: string; referral?: string; shop?: string; drip?: string } | null> {
  const order = await orderById(orderId);
  if (!order || order.status !== "released") return null;
  const terms = (order.terms ?? {}) as RewardTermsSnapshot & { drop?: { claimer?: string } };
  // A drop claim earns no cashback (the funder paid for a gift); its claimer may get gas to get started.
  if (terms.drop?.claimer) return accrueGasDrip(order, terms.drop.claimer);
  // Orders quoted before the programme existed carry no reward terms and earn nothing.
  if (!terms.rewards) return null;
  const commission = commissionLocal(terms, Number(order.amountLocal));
  const multiplier = terms.rewards.multiplier;

  // Everything slow happens before the lock: prices and the referral checks.
  const [rate, qie, referrer, shop] = await Promise.all([
    currentRate(order.currency as RateCurrency),
    rewardQiePerUsd(),
    referralFor(order),
    shopFor(order),
  ]);
  const toWei = (local: number) => localToQieWei(local, rate.localPerUsd, qie);

  return db().transaction(async (tx) => {
    await tx.execute(LOCK);
    const [now] = await tx.select({ status: orders.status }).from(orders).where(eq(orders.id, order.id)).limit(1);
    if (now?.status !== "released") return null;

    const result: { cashback?: string; referral?: string; shop?: string } = {};
    result.cashback = await earn(tx, {
      // A bill paid through its inbox: the cashback goes to the person (the owner), never to the inbox contract.
      wallet: order.owner ?? order.payer,
      kind: "cashback",
      orderId: order.id,
      currency: order.currency,
      want: cashbackLocal(commission, multiplier),
      multiplier,
      toWei,
    });
    if (shop) {
      result.shop = await earn(tx, {
        wallet: shop,
        kind: "shop",
        orderId: order.id,
        currency: order.currency,
        want: shopLocal(commission),
        multiplier: null,
        toWei,
      });
    }
    // A storefront order never also pays that shop as the inviter (paid once, D34), even when the shop share itself
    // was withheld (shop closed, wallets linked).
    if (referrer && referrer !== order.viaShop) {
      result.referral = await earn(tx, {
        wallet: referrer,
        kind: "referral",
        orderId: order.id,
        currency: order.currency,
        want: referralLocal(commission),
        multiplier: null,
        toWei,
      });
    }
    return result;
  });
}

/**
 * The inviter to pay for this order, if any: recorded on the friend's first order (`referrerFor`), paid for
 * `REWARDS.referralWindowDays` after that, and only to an inviter who has had a bill delivered themselves.
 */
async function referralFor(order: Awaited<ReturnType<typeof orderById>> & object): Promise<string | null> {
  const referrer = await referrerFor(order);
  if (!referrer) return null;
  const inviter = referrer.toLowerCase();
  // A suspended agent earns nothing from links while suspended, invites included.
  if (await isSuspendedAgent(inviter)) return null;
  const [me] = await db().select({ referredAt: wallets.referredAt }).from(wallets).where(eq(wallets.address, order.payer)).limit(1);
  const joined = me?.referredAt?.getTime() ?? Date.now();
  if ((order.paidAt?.getTime() ?? Date.now()) - joined > REWARDS.referralWindowDays * 86_400_000) return null;
  const [own] = await db()
    .select({ n: sql<number>`count(*)::int` })
    .from(orders)
    .where(and(eq(orders.payer, inviter), inArray(orders.status, ["released", "delivered_after_refund"])));
  return (own?.n ?? 0) > 0 ? inviter : null;
}

/**
 * The shop whose storefront link this order came through: only while it is open (active, QIE ID still
 * qualifying), isn't the payer, and the two wallets haven't funded each other (a shop buying through its own link
 * from a second wallet would otherwise collect the shop share on top of the cashback).
 */
async function shopFor(order: Awaited<ReturnType<typeof orderById>> & object): Promise<string | null> {
  if (!order.viaShop || order.viaShop === order.payer) return null;
  if (!(await shopIsOpen(order.viaShop))) return null;
  const linked = await walletsLinked(getAddress(order.payer), getAddress(order.viaShop));
  if (linked) {
    console.warn(`[rewards] ${order.payer} and shop ${order.viaShop} have funded each other; no shop share`);
    return null;
  }
  return order.viaShop;
}

type Tx = Parameters<Parameters<ReturnType<typeof db>["transaction"]>[0]>[0];

async function earn(
  tx: Tx,
  input: {
    wallet: string;
    kind: Kind;
    orderId: string;
    currency: string;
    want: number;
    multiplier: number | null;
    toWei: (local: number) => bigint;
  },
): Promise<string> {
  const [existing] = await tx
    .select({ status: rewards.status })
    .from(rewards)
    .where(and(eq(rewards.orderId, input.orderId), eq(rewards.kind, input.kind), eq(rewards.wallet, input.wallet)))
    .limit(1);
  if (existing) return existing.status;

  const today = sql`${rewards.createdAt} > now() - interval '24 hours' and ${rewards.kind} in ('cashback', 'referral', 'shop', 'gas_drip') and ${rewards.status} not in ('void', 'skipped')`;
  const sums = { local: sql<string>`coalesce(sum(${rewards.amountLocal}), 0)`, wei: sql<string>`coalesce(sum(${rewards.amountWei}), 0)` };
  const [mine] = await tx.select(sums).from(rewards).where(and(eq(rewards.wallet, input.wallet), today));
  const [all] = await tx.select(sums).from(rewards).where(today);

  // Naira caps first, then the same caps in QIE as a hard ceiling whatever the price does.
  let amount = withinCaps(input.want, Number(mine?.local ?? 0), Number(all?.local ?? 0));
  let wei = amount > 0 ? input.toWei(amount) : 0n;
  const roomWei = [
    parseEther(String(REWARDS.perWalletDailyQie)) - BigInt(mine?.wei ?? "0"),
    parseEther(String(REWARDS.programDailyQie)) - BigInt(all?.wei ?? "0"),
  ].reduce((a, b) => (a < b ? a : b));
  if (wei > roomWei) {
    wei = roomWei > 0n ? roomWei : 0n;
    amount = wei > 0n ? Math.floor((amount * Number(wei)) / Number(input.toWei(amount)) * 100) / 100 : 0;
  }

  const status = wei > 0n ? "pending" : "skipped";
  const note =
    input.want <= 0 ? "no margin on this order" : amount < input.want ? (amount > 0 ? "daily cap: part paid" : "daily cap reached") : null;
  await tx
    .insert(rewards)
    .values({
      wallet: input.wallet,
      kind: input.kind,
      orderId: input.orderId,
      amountLocal: amount.toFixed(2),
      currency: input.currency,
      amountWei: wei.toString(),
      multiplier: input.multiplier?.toFixed(2) ?? null,
      status,
      note,
    })
    .onConflictDoNothing();
  return status;
}

/**
 * The provider reversed an order after it was released (we refund the payer from the treasury). Rewards not yet
 * sent are voided; rewards already sent (or being sent) are taken back from the next payout with a negative row.
 * Under the rewards lock with the rows locked, so it can't miss a row a payout is picking up at the same moment.
 */
export async function offsetRewards(orderId: string): Promise<void> {
  await db().transaction(async (tx) => {
    await tx.execute(LOCK);
    const rows = await tx
      .select()
      .from(rewards)
      .where(and(eq(rewards.orderId, orderId), inArray(rewards.kind, EARNED)))
      .for("update");
    for (const row of rows) {
      if (row.status === "pending" && !row.payoutId) {
        await tx.update(rewards).set({ status: "void", note: "order reversed" }).where(eq(rewards.id, row.id));
      } else if (row.status === "sending" || row.status === "sent") {
        await tx
          .insert(rewards)
          .values({
            wallet: row.wallet,
            kind: `${row.kind}_reversal`,
            orderId,
            amountLocal: (-Number(row.amountLocal)).toFixed(2),
            currency: row.currency,
            amountWei: (-BigInt(row.amountWei)).toString(),
            status: "pending",
            note: "order reversed after the reward was sent",
          })
          .onConflictDoNothing();
      }
    }
  });
}

export type PayoutResult = { sent: number; waiting: number; voided: number } | { skipped: "no_rewards_key" | "low_balance" };

/**
 * Sends every wallet's pending rewards that add up to at least `REWARDS.minPayoutQie`, one QIE transfer per wallet,
 * from the rewards lane (stored before broadcast, never sent twice). A payout interrupted by a crash is finished
 * on the next run with the same transaction. A reward whose order is no longer released is voided, never paid.
 */
export async function payoutRewards(): Promise<PayoutResult> {
  if (!serverEnv().REWARDS_KEY) return { skipped: "no_rewards_key" };

  // Finish anything a previous run started.
  const unfinished = await db().select().from(rewardPayouts).where(eq(rewardPayouts.status, "sending"));
  let sent = 0;
  for (const payout of unfinished) if (await sendPayout(payout)) sent++;

  // A reversal that somehow missed its offset still never gets paid.
  const voided = await db()
    .update(rewards)
    .set({ status: "void", note: "order not released" })
    .where(
      and(
        eq(rewards.status, "pending"),
        isNull(rewards.payoutId),
        sql`${rewards.amountWei} > 0`,
        sql`not exists (select 1 from ${orders} o where o.id = ${rewards.orderId} and o.status = 'released')`,
      ),
    )
    .returning({ id: rewards.id });

  const min = parseEther(String(REWARDS.minPayoutQie));
  const due = await db()
    .select({ wallet: rewards.wallet, total: sql<string>`sum(${rewards.amountWei})` })
    .from(rewards)
    .where(and(eq(rewards.status, "pending"), isNull(rewards.payoutId)))
    .groupBy(rewards.wallet)
    .having(sql`sum(${rewards.amountWei}) >= ${min.toString()}`);

  let balance = await publicClient().getBalance({ address: laneAddress("rewards") });
  const reserve = parseEther(String(REWARDS.gasReserveQie));
  let waiting = 0;
  for (const { wallet } of due) {
    const payout = await db().transaction(async (tx) => {
      await tx.execute(LOCK);
      const rows = await tx
        .select({ id: rewards.id, amountWei: rewards.amountWei })
        .from(rewards)
        .where(
          and(
            eq(rewards.wallet, wallet),
            eq(rewards.status, "pending"),
            isNull(rewards.payoutId),
            sql`(${rewards.amountWei} < 0 or exists (select 1 from ${orders} o where o.id = ${rewards.orderId} and o.status = 'released'))`,
          ),
        )
        .for("update");
      const total = rows.reduce((sum, r) => sum + BigInt(r.amountWei), 0n);
      if (total < min) return null;
      if (balance - total < reserve) return "low" as const;
      const [created] = await tx.insert(rewardPayouts).values({ wallet, amountWei: total.toString() }).returning();
      await tx
        .update(rewards)
        .set({ payoutId: created.id, status: "sending" })
        .where(inArray(rewards.id, rows.map((r) => r.id)));
      return created;
    });
    if (payout === null) continue;
    if (payout === "low") {
      waiting++;
      console.error(`[rewards] rewards wallet ${laneAddress("rewards")} is too low to pay ${wallet}; top it up`);
      continue;
    }
    balance -= BigInt(payout.amountWei);
    if (await sendPayout(payout)) sent++;
  }
  return waiting && !sent ? { skipped: "low_balance" } : { sent, waiting, voided: voided.length };
}

async function sendPayout(payout: typeof rewardPayouts.$inferSelect): Promise<boolean> {
  try {
    const result = await sendOperatorTx({
      lane: "rewards",
      purpose: "reward_payout",
      refId: payout.id,
      to: getAddress(payout.wallet),
      data: "0x",
      value: BigInt(payout.amountWei),
    });
    await db().transaction(async (tx) => {
      await tx
        .update(rewardPayouts)
        .set({ status: "sent", txHash: result.txHash ?? null, sentAt: new Date() })
        .where(eq(rewardPayouts.id, payout.id));
      await tx.update(rewards).set({ status: "sent" }).where(eq(rewards.payoutId, payout.id));
    });
    console.log(`[rewards] paid ${payout.amountWei} wei to ${payout.wallet} (tx ${result.txHash})`);
    return true;
  } catch (error) {
    // Left as "sending": the next run sends the same stored transaction again, up to a limit.
    const attempts = payout.attempts + 1;
    const failed = attempts >= REWARDS.payoutMaxAttempts;
    await db()
      .update(rewardPayouts)
      .set({ attempts, ...(failed ? { status: "failed" } : {}) })
      .where(eq(rewardPayouts.id, payout.id));
    console.error(
      `[rewards] payout ${payout.id} failed (attempt ${attempts}${failed ? ", stopped: needs an operator" : ""})`,
      error instanceof Error ? error.message : error,
    );
    return false;
  }
}

/**
 * Works out the rewards of released orders that don't have them yet. The release hook just wakes the payout job;
 * this is where accrual happens, outside the operator's signing lock.
 */
export async function accrueMissedRewards(): Promise<number> {
  const missed = await db()
    .select({ id: orders.id })
    .from(orders)
    .where(
      and(
        eq(orders.status, "released"),
        sql`${orders.settledAt} > now() - interval '7 days'`,
        sql`${orders.terms} ? 'rewards'`,
        sql`not exists (select 1 from ${rewards} r where r.order_id = ${orders.id} and r.kind = 'cashback')`,
      ),
    )
    .limit(50);
  for (const { id } of missed) await accrueRewards(id).catch(() => null);
  // Drop claims: the claimer's one-time gas drip, once the claim is released.
  const claims = await db()
    .select({ id: orders.id })
    .from(orders)
    .where(
      and(
        eq(orders.status, "released"),
        eq(orders.surface, "drop"),
        sql`${orders.settledAt} > now() - interval '7 days'`,
        sql`not exists (select 1 from ${rewards} r where r.wallet = ${orders.claimer} and r.kind = 'gas_drip')`,
        sql`not exists (select 1 from ${rewards} r where r.order_id = ${orders.id} and r.kind = 'gas_drip_skipped')`,
      ),
    )
    .limit(50);
  for (const { id } of claims) await accrueRewards(id).catch(() => null);
  return missed.length + claims.length;
}

/**
 * A drop claimer's first QIE: once per wallet, and only when the wallet has less than the drip, so the next
 * bill they pay themselves has its network fee covered. Paid by the rewards lane with the other rewards.
 */
async function accrueGasDrip(order: NonNullable<Awaited<ReturnType<typeof orderById>>>, claimer: string): Promise<{ drip?: string } | null> {
  const wei = parseEther(String(REWARDS.gasDripQie));
  const wallet = claimer.toLowerCase();
  const balance = await publicClient()
    .getBalance({ address: getAddress(wallet) })
    .catch(() => null);
  const [rate, qie] = await Promise.all([currentRate(order.currency as RateCurrency), rewardQiePerUsd()]);
  const local = qie > 0 ? (REWARDS.gasDripQie / qie) * rate.localPerUsd : 0;
  return db().transaction(async (tx) => {
    await tx.execute(LOCK);
    const [now] = await tx.select({ status: orders.status }).from(orders).where(eq(orders.id, order.id)).limit(1);
    if (now?.status !== "released") return null;
    // Once per wallet and once per phone number (new wallets are free; numbers aren't), within the programme's cap.
    const [had] = await tx.execute(sql`
      select 1 from ${rewards} r join ${orders} o on o.id = r.order_id
      where r.kind = 'gas_drip' and (r.wallet = ${wallet} or o.recipient_hash = ${order.recipientHash}) limit 1`).then((r) => r.rows);
    if (had) return null;
    const [all] = await tx
      .select({ wei: sql<string>`coalesce(sum(${rewards.amountWei}), 0)` })
      .from(rewards)
      .where(sql`${rewards.createdAt} > now() - interval '24 hours' and ${rewards.kind} in ('cashback', 'referral', 'shop', 'gas_drip') and ${rewards.status} not in ('void', 'skipped')`);
    const overCap = BigInt(all?.wei ?? "0") + wei > parseEther(String(REWARDS.programDailyQie));
    const funded = overCap || (balance !== null && balance >= wei);
    await tx
      .insert(rewards)
      .values({
        wallet,
        // A wallet that already holds enough QIE gets no drip; the row stops this order being looked at again.
        kind: funded ? "gas_drip_skipped" : "gas_drip",
        orderId: order.id,
        amountLocal: (funded ? 0 : local).toFixed(2),
        currency: order.currency,
        amountWei: funded ? "0" : wei.toString(),
        status: funded ? "skipped" : "pending",
        note: overCap ? "programme daily cap" : funded ? "wallet already had QIE" : "drop claim",
      })
      .onConflictDoNothing();
    return funded ? null : { drip: wei.toString() };
  });
}

// ── What screens show ───────────────────────────────────────────────────────────────────────────

/** The payer's cashback on one order, for the order page. */
export async function cashbackForOrder(orderId: string, payer: string) {
  const rows = await db()
    .select({
      kind: rewards.kind,
      amountLocal: rewards.amountLocal,
      amountWei: rewards.amountWei,
      status: rewards.status,
      txHash: rewardPayouts.txHash,
    })
    .from(rewards)
    .leftJoin(rewardPayouts, eq(rewardPayouts.id, rewards.payoutId))
    .where(and(eq(rewards.orderId, orderId), eq(rewards.wallet, payer), eq(rewards.kind, "cashback")))
    .limit(1);
  const row = rows[0];
  if (!row || row.status === "skipped" || row.status === "void") return null;
  return {
    amountLocal: Number(row.amountLocal),
    amountWei: row.amountWei,
    status: row.status === "sent" ? ("sent" as const) : ("on_its_way" as const),
    txUrl: row.txHash ? explorerTxUrl(activeNetwork(), row.txHash) : null,
  };
}

export interface RewardsSummary {
  tier: { tier: "default" | "paidId" | "verified"; multiplier: number; qieName: string | null };
  earned: { wei: string; local: number };
  sent: { wei: string };
  pending: { wei: string };
  today: { local: number; cap: number };
  caps: { perOrder: number; perDay: number };
  invite: { code: string; name: string | null; friends: number; earnedWei: string; earnedLocal: number };
  invitedBy: string | null;
  recent: {
    id: string;
    kind: string;
    /** Only for your own orders: an invite or shop reward never reveals someone else's order. */
    orderId: string | null;
    service: string;
    serviceLogo: string | null;
    amountLocal: number;
    amountWei: string;
    status: string;
    note: string | null;
    txUrl: string | null;
    at: string;
  }[];
}

export async function rewardsSummary(wallet: Address): Promise<RewardsSummary> {
  const address = wallet.toLowerCase();
  const [identity, code] = await Promise.all([identityFor(wallet), ensureRefCode(wallet)]);
  const counted = sql`${rewards.status} in ('pending', 'sending', 'sent')`;

  const [totals] = await db()
    .select({
      wei: sql<string>`coalesce(sum(${rewards.amountWei}), 0)`,
      local: sql<string>`coalesce(sum(${rewards.amountLocal}), 0)`,
      sentWei: sql<string>`coalesce(sum(${rewards.amountWei}) filter (where ${rewards.status} = 'sent'), 0)`,
      todayLocal: sql<string>`coalesce(sum(${rewards.amountLocal}) filter (where ${rewards.createdAt} > now() - interval '24 hours' and ${rewards.kind} in ('cashback', 'referral', 'shop')), 0)`,
      referralWei: sql<string>`coalesce(sum(${rewards.amountWei}) filter (where ${rewards.kind} like 'referral%'), 0)`,
      referralLocal: sql<string>`coalesce(sum(${rewards.amountLocal}) filter (where ${rewards.kind} like 'referral%'), 0)`,
    })
    .from(rewards)
    .where(and(eq(rewards.wallet, address), counted));

  const [me] = await db().select({ referrer: wallets.referrer }).from(wallets).where(eq(wallets.address, address)).limit(1);
  const [friends] = await db().select({ n: sql<number>`count(*)::int` }).from(wallets).where(eq(wallets.referrer, address));
  let invitedBy: string | null = null;
  if (me?.referrer) {
    const inviter = await identityFor(getAddress(me.referrer)).catch(() => null);
    invitedBy = inviter?.qieName ?? `${me.referrer.slice(0, 6)}…${me.referrer.slice(-4)}`;
  }

  const recent = await db()
    .select({
      id: rewards.id,
      kind: rewards.kind,
      orderId: rewards.orderId,
      serviceId: orders.serviceId,
      amountLocal: rewards.amountLocal,
      amountWei: rewards.amountWei,
      status: rewards.status,
      note: rewards.note,
      txHash: rewardPayouts.txHash,
      at: rewards.createdAt,
    })
    .from(rewards)
    .innerJoin(orders, eq(orders.id, rewards.orderId))
    .leftJoin(rewardPayouts, eq(rewardPayouts.id, rewards.payoutId))
    .where(and(eq(rewards.wallet, address), sql`${rewards.status} <> 'void'`))
    .orderBy(desc(rewards.createdAt))
    .limit(30);

  const sentWei = BigInt(totals?.sentWei ?? "0");
  const earnedWei = BigInt(totals?.wei ?? "0");
  const network = activeNetwork();
  return {
    tier: { ...tierFor(identity), qieName: identity.qieName },
    earned: { wei: earnedWei.toString(), local: Number(totals?.local ?? 0) },
    sent: { wei: sentWei.toString() },
    pending: { wei: (earnedWei - sentWei).toString() },
    today: { local: Number(totals?.todayLocal ?? 0), cap: REWARDS.perWalletDailyLocal },
    caps: { perOrder: REWARDS.perOrderMaxLocal, perDay: REWARDS.perWalletDailyLocal },
    invite: {
      code,
      name: identity.qieName,
      friends: friends?.n ?? 0,
      earnedWei: totals?.referralWei ?? "0",
      earnedLocal: Number(totals?.referralLocal ?? 0),
    },
    invitedBy,
    recent: recent.map((r) => {
      const service = serviceById(r.serviceId);
      return {
        id: r.id,
        kind: r.kind,
        orderId: r.kind.startsWith("referral") || r.kind.startsWith("shop") ? null : r.orderId,
        service: service?.name ?? r.serviceId,
        serviceLogo: service?.logo ?? null,
        amountLocal: Number(r.amountLocal),
        amountWei: r.amountWei,
        status: r.status,
        note: r.note,
        txUrl: r.txHash ? explorerTxUrl(network, r.txHash) : null,
        at: r.at.toISOString(),
      };
    }),
  };
}
