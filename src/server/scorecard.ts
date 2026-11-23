import { cacheLife, cacheTag } from "next/cache";
import { sql } from "drizzle-orm";
import { type Address, getAddress } from "viem";

import { explorerAddressUrl } from "@/config/chain";
import { FEED, SCORECARD } from "@/config/constants";
import { serverEnv } from "@/config/env";
import { serviceById } from "@/config/services";
import { fiatRateFeedAbi } from "@/lib/abi/fiat-rate-feed";
import { publicClient } from "@/server/chain/client";
import { activeNetwork } from "@/server/chain/network";
import { db } from "@/server/db/client";

/**
 * The public scorecard (C9, D14): how often orders arrive, how fast, and how fast money comes back when they
 * don't, from our database, checked against the escrow's own events. Everything here is public: counts, rates
 * and amounts only, never a recipient.
 */

const DELIVERED = ["released", "delivered_after_refund"];
const RETURNED = ["refunded", "reclaimed"];
const MOVING = ["awaiting_payment", "held", "delivering", "delivered", "failed", "needs_review", "reversed"];

export interface Scorecard {
  at: string;
  windowDays: number;
  totals: {
    paid: number;
    delivered: number;
    refunded: number;
    reclaimed: number;
    inProgress: number;
    /** Delivered ÷ finished (delivered + refunded + taken back). */
    deliveredRate: number | null;
    volumeLocal: number;
    volumeQusdc: number;
  };
  times: {
    deliverP50: number | null;
    deliverP90: number | null;
    refundP50: number | null;
    refundP90: number | null;
  };
  services: {
    id: string;
    name: string;
    logo: string | null;
    orders: number;
    delivered: number;
    refunded: number;
    deliveredRate: number | null;
    deliverP50: number | null;
  }[];
  trend: { day: string; delivered: number; refunded: number }[];
  reconciliation: {
    escrow: string | null;
    escrowUrl: string | null;
    db: { released: number; refunded: number; reclaimed: number };
    chain: { released: number; refunded: number; reclaimed: number };
    matches: boolean;
  };
  feed: { address: string; url: string; ngnPerUsd: number; updatedAt: string; round: number } | null;
  referenceMedianRefundHours: number;
}

function rows<T>(result: { rows: unknown[] }): T[] {
  return result.rows as T[];
}

const num = (v: unknown): number => Number(v ?? 0);
const numOrNull = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));
const list = (values: string[]) => sql.join(values.map((v) => sql`${v}`), sql`, `);

async function readFeed(): Promise<Scorecard["feed"]> {
  const address = serverEnv().NGN_FEED_ADDRESS;
  if (!address) return null;
  try {
    const feed = getAddress(address);
    const [roundId, answer, , updatedAt] = await publicClient().readContract({
      address: feed,
      abi: fiatRateFeedAbi,
      functionName: "latestRoundData",
    });
    if (answer <= 0n) return null;
    return {
      address: feed,
      url: explorerAddressUrl(activeNetwork(), feed),
      ngnPerUsd: 10 ** FEED.decimals / Number(answer),
      updatedAt: new Date(Number(updatedAt) * 1000).toISOString(),
      round: Number(roundId),
    };
  } catch {
    return null;
  }
}

/** Recomputed at most once a minute; short enough that it is never baked into the build. */
export async function scorecard(): Promise<Scorecard> {
  "use cache";
  cacheLife({ stale: 30, revalidate: SCORECARD.revalidateSeconds, expire: 240 });
  cacheTag("scorecard");

  const env = serverEnv();
  const escrow = env.ESCROW_ADDRESS ? (getAddress(env.ESCROW_ADDRESS) as Address) : null;
  const escrowLower = escrow?.toLowerCase() ?? "";
  const since = sql`now() - make_interval(days => ${SCORECARD.trendDays})`;

  const [totalsRes, servicesRes, trendRes, dbCountsRes, chainCountsRes, feed] = await Promise.all([
    db().execute(sql`
      select
        count(*)                                                        as paid,
        count(*) filter (where status in (${list(DELIVERED)}))          as delivered,
        count(*) filter (where status = 'refunded')                     as refunded,
        count(*) filter (where status = 'reclaimed')                    as reclaimed,
        count(*) filter (where status in (${list(MOVING)}))             as in_progress,
        coalesce(sum(amount_local) filter (where status in (${list(DELIVERED)})), 0) as volume_local,
        coalesce(sum(amount_qusdc) filter (where status in (${list(DELIVERED)})), 0) as volume_qusdc,
        percentile_cont(0.5) within group (order by extract(epoch from delivered_at - paid_at))
          filter (where delivered_at is not null and status in (${list(DELIVERED)}))  as deliver_p50,
        percentile_cont(0.9) within group (order by extract(epoch from delivered_at - paid_at))
          filter (where delivered_at is not null and status in (${list(DELIVERED)}))  as deliver_p90,
        percentile_cont(0.5) within group (order by extract(epoch from settled_at - paid_at))
          filter (where settled_at is not null and status in (${list(RETURNED)}))     as refund_p50,
        percentile_cont(0.9) within group (order by extract(epoch from settled_at - paid_at))
          filter (where settled_at is not null and status in (${list(RETURNED)}))     as refund_p90
      from orders
      where paid_at is not null and paid_at >= ${since}`),
    db().execute(sql`
      select service_id,
        count(*) as orders,
        count(*) filter (where status in (${list(DELIVERED)})) as delivered,
        count(*) filter (where status in (${list(RETURNED)}))  as refunded,
        percentile_cont(0.5) within group (order by extract(epoch from delivered_at - paid_at))
          filter (where delivered_at is not null and status in (${list(DELIVERED)})) as deliver_p50
      from orders
      where paid_at is not null and paid_at >= ${since}
      group by service_id
      order by count(*) desc`),
    db().execute(sql`
      select to_char(d.day, 'YYYY-MM-DD') as day,
        count(o.id) filter (where o.status in (${list(DELIVERED)})) as delivered,
        count(o.id) filter (where o.status in (${list(RETURNED)}))  as refunded
      from generate_series(
        date_trunc('day', now() at time zone 'Africa/Lagos') - make_interval(days => ${SCORECARD.trendDays - 1}),
        date_trunc('day', now() at time zone 'Africa/Lagos'),
        interval '1 day') as d(day)
      left join orders o
        on o.paid_at is not null
       and date_trunc('day', o.paid_at at time zone 'Africa/Lagos') = d.day
      group by d.day
      order by d.day`),
    // What our database says happened on chain: releases from the order history, refunds and take-backs from
    // the refunds ledger (a treasury refund after a reversal is not an escrow event, so it is left out).
    db().execute(sql`
      select
        (select count(distinct e.order_id) from order_events e join orders o on o.id = e.order_id
          where o.escrow_address = ${escrowLower} and e.to_status = 'released')            as released,
        (select count(*) from refunds r join orders o on o.id = r.order_id
          where o.escrow_address = ${escrowLower} and r.kind in ('auto', 'pot'))            as refunded,
        (select count(*) from refunds r join orders o on o.id = r.order_id
          where o.escrow_address = ${escrowLower} and r.kind = 'reclaim')                   as reclaimed`),
    db().execute(sql`
      select
        count(*) filter (where event_name = 'OrderReleased')                               as released,
        count(*) filter (where event_name in ('OrderRefunded', 'OrderRefundedToPot'))     as refunded,
        count(*) filter (where event_name = 'OrderReclaimed')                              as reclaimed
      from chain_events where address = ${escrowLower}`),
    readFeed(),
  ]);

  const t = rows<Record<string, unknown>>(totalsRes)[0] ?? {};
  const delivered = num(t.delivered);
  const refunded = num(t.refunded);
  const reclaimed = num(t.reclaimed);
  const finished = delivered + refunded + reclaimed;

  const dbCounts = rows<Record<string, unknown>>(dbCountsRes)[0] ?? {};
  const chainCounts = rows<Record<string, unknown>>(chainCountsRes)[0] ?? {};
  const dbC = { released: num(dbCounts.released), refunded: num(dbCounts.refunded), reclaimed: num(dbCounts.reclaimed) };
  const chainC = {
    released: num(chainCounts.released),
    refunded: num(chainCounts.refunded),
    reclaimed: num(chainCounts.reclaimed),
  };

  return {
    at: new Date().toISOString(),
    windowDays: SCORECARD.trendDays,
    totals: {
      paid: num(t.paid),
      delivered,
      refunded,
      reclaimed,
      inProgress: num(t.in_progress),
      deliveredRate: finished ? delivered / finished : null,
      volumeLocal: num(t.volume_local),
      volumeQusdc: num(t.volume_qusdc) / 1e6,
    },
    times: {
      deliverP50: numOrNull(t.deliver_p50),
      deliverP90: numOrNull(t.deliver_p90),
      refundP50: numOrNull(t.refund_p50),
      refundP90: numOrNull(t.refund_p90),
    },
    services: rows<Record<string, unknown>>(servicesRes).map((r) => {
      const service = serviceById(String(r.service_id));
      const d = num(r.delivered);
      const f = d + num(r.refunded);
      return {
        id: String(r.service_id),
        // "MTN" sells both airtime and data: name the kind so the two rows read apart.
        name: service
          ? service.kind === "airtime" || service.kind === "data"
            ? `${service.name} ${service.kind}`
            : service.name
          : String(r.service_id),
        logo: service?.logo ?? null,
        orders: num(r.orders),
        delivered: d,
        refunded: num(r.refunded),
        deliveredRate: f ? d / f : null,
        deliverP50: numOrNull(r.deliver_p50),
      };
    }),
    trend: rows<Record<string, unknown>>(trendRes).map((r) => ({
      day: String(r.day),
      delivered: num(r.delivered),
      refunded: num(r.refunded),
    })),
    reconciliation: {
      escrow,
      escrowUrl: escrow ? explorerAddressUrl(activeNetwork(), escrow) : null,
      db: dbC,
      chain: chainC,
      matches:
        dbC.released === chainC.released && dbC.refunded === chainC.refunded && dbC.reclaimed === chainC.reclaimed,
    },
    feed,
    referenceMedianRefundHours: SCORECARD.referenceMedianRefundHours,
  };
}
