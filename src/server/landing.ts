import { cacheLife, cacheTag } from "next/cache";
import { sql } from "drizzle-orm";

import { getAddress } from "viem";

import { explorerAddressUrl, explorerTxUrl } from "@/config/chain";
import { serverEnv } from "@/config/env";
import { SCORECARD } from "@/config/constants";
import { serviceById } from "@/config/services";
import { activeNetwork } from "@/server/chain/network";
import { db } from "@/server/db/client";

/**
 * The landing page's live proof: the last orders that finished on the escrow, delivered or refunded. Public, so it
 * carries what the scorecard already shows and nothing that leads to the order or its payer: no order id (an id
 * opens the order page), no recipient, and a transaction link only for releases (escrow → treasury), never for a
 * refund, whose transaction pays the payer's own wallet.
 */

export interface Outcome {
  outcome: "delivered" | "refunded";
  service: { name: string; kind: string; logo: string | null };
  amountLocal: number;
  /** Seconds from payment landing in the escrow to delivery (or to the refund). */
  seconds: number | null;
  finishedAt: string;
  txUrl: string | null;
}

const FEED_SIZE = 12;

export async function recentOutcomes(): Promise<Outcome[]> {
  "use cache";
  cacheLife({ stale: 30, revalidate: SCORECARD.revalidateSeconds, expire: 240 });
  cacheTag("scorecard");

  const result = await db().execute(sql`
    select status, service_id, kind, amount_local, settled_tx_hash,
      coalesce(settled_at, delivered_at, updated_at) as finished_at,
      case
        when status = 'released' then extract(epoch from delivered_at - paid_at)
        else extract(epoch from settled_at - paid_at)
      end as seconds
    from orders
    where paid_at is not null
      -- The two plain endings. A reclaim (the payer took it back after the delay) and a delivery that landed after
      -- its refund are real but rare, and a one-line feed row would misdescribe them.
      and status in ('released', 'refunded')
    order by coalesce(settled_at, delivered_at, updated_at) desc
    limit ${FEED_SIZE}`);

  const network = activeNetwork();
  return (result.rows as Record<string, unknown>[]).map((row) => {
    const service = serviceById(String(row.service_id));
    const delivered = row.status === "released";
    return {
      outcome: delivered ? "delivered" : "refunded",
      service: { name: service?.name ?? String(row.service_id), kind: String(row.kind), logo: service?.logo ?? null },
      amountLocal: Number(row.amount_local),
      seconds: row.seconds === null || row.seconds === undefined ? null : Math.max(1, Math.round(Number(row.seconds))),
      finishedAt: new Date(String(row.finished_at)).toISOString(),
      txUrl: delivered && row.settled_tx_hash ? explorerTxUrl(network, String(row.settled_tx_hash)) : null,
    };
  });
}

export interface EscrowSnapshot {
  address: string | null;
  url: string | null;
  /** Naira the escrow holds right now for orders still on their way. */
  heldLocal: number;
  heldOrders: number;
}

/** The escrow card in the hero: which contract holds the money, and how much it holds this minute. */
export async function escrowSnapshot(): Promise<EscrowSnapshot> {
  "use cache";
  cacheLife({ stale: 30, revalidate: SCORECARD.revalidateSeconds, expire: 240 });
  cacheTag("scorecard");

  const address = serverEnv().ESCROW_ADDRESS ? getAddress(serverEnv().ESCROW_ADDRESS!) : null;
  const result = await db().execute(sql`
    select coalesce(sum(amount_local), 0) as held, count(*) as n
    from orders
    where status in ('held', 'delivering', 'delivered', 'needs_review', 'failed')`);
  const row = (result.rows[0] ?? {}) as { held?: unknown; n?: unknown };
  return {
    address,
    url: address ? explorerAddressUrl(activeNetwork(), address) : null,
    heldLocal: Number(row.held ?? 0),
    heldOrders: Number(row.n ?? 0),
  };
}
