import "server-only";

import { formatUnits } from "viem";

import { QIE_CHAIN_ID } from "@/config/qie";
import { EVM_SOURCE_CHAINS, findChain } from "@/engine/chains";
import { type RowStatus, STATUSES, transferRow, type TransferRowView } from "@/features/explorer/row";
import type { ServerTransfer } from "@/features/flow/api";
import { listRecent, publicTransfer, type TransferRow } from "@/server/transfers/store";

/**
 * /explorer: everyone's transfers, read from the server's own records (each tx checked on chain before it was stored),
 * never from a browser. Each row is the same view Activity and /t/<id> show (features/explorer/row.ts).
 */

export { STATUSES };
export type ExplorerStatus = RowStatus;

interface Entry extends TransferRowView {
  usd: number | null;
  /** QIE landed (lane transfers), for the totals. */
  qieOut: number;
  /** Seconds from the release signature to QIE paying out. */
  releaseSeconds: number | null;
  /** Every hash, address, amount, symbol and chain name, lower case. Stays on the server. */
  match: string;
}

const LEDGER_SIZE = 2_000;
const PAGE_SIZE = 10;

function entry(r: TransferRow): Entry {
  // The public shape is the browser's ServerTransfer, with the lane and router typed loosely in the database.
  const row = transferRow(publicTransfer(r) as unknown as ServerTransfer);
  const plan = r.kind === "plan";
  const done = row.status === "done";
  const match = [
    r.id,
    r.userAddress,
    r.recipient,
    r.sourceTx,
    r.fillTx,
    r.burnTx,
    r.releaseTx,
    r.refundTx,
    r.finishTx,
    r.requestId,
    ...(r.legs ?? []).map((l) => l.tx),
    row.from.symbol,
    row.to.symbol,
    row.from.amount,
    row.to.amount,
    findChain(row.from.chainId)?.name,
    findChain(row.to.chainId)?.name,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  return {
    ...row,
    usd: r.fromUsd === null ? null : Number(r.fromUsd),
    qieOut: !plan && done && r.releasedQie ? Number(formatUnits(BigInt(r.releasedQie), 18)) : 0,
    releaseSeconds: !plan && done && r.burnedAt ? Math.max(0, Math.round((r.updatedAt.getTime() - r.burnedAt.getTime()) / 1000)) : null,
    match,
  };
}

export interface Ledger {
  entries: Entry[];
  live: boolean;
}

/** Every transfer, newest first. A database outage gives an empty, not-live ledger rather than an error page. */
export async function getLedger(): Promise<Ledger> {
  try {
    const rows = await listRecent(LEDGER_SIZE);
    return { entries: rows.map(entry), live: true };
  } catch {
    return { entries: [], live: false };
  }
}

function median(values: number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
}

/**
 * The explorer's totals. Money counts as moved only once it was delivered: a transfer still on its way (or waiting for
 * its sender) hasn't moved anything yet. Each chain the bridge serves gets its count each way, used or not.
 */
export function ledgerTotals(entries: Entry[]) {
  const delivered = entries.filter((e) => e.status === "done");
  const ended = entries.filter((e) => e.status !== "pending").length;
  const chains = new Map<number, { into: number; out: number }>(EVM_SOURCE_CHAINS.map((c) => [c.id, { into: 0, out: 0 }]));
  for (const e of entries) {
    if (e.direction === "local") continue; // a swap on QIE crosses no chain
    const other = e.direction === "in" ? e.from.chainId : e.to.chainId;
    if (other === QIE_CHAIN_ID) continue;
    const seen = chains.get(other) ?? { into: 0, out: 0 };
    if (e.direction === "in") seen.into += 1;
    else seen.out += 1;
    chains.set(other, seen);
  }
  return {
    transfers: entries.length,
    delivered: delivered.length,
    deliveredPct: ended ? Math.round((delivered.length / ended) * 100) : null,
    into: entries.filter((e) => e.direction === "in").length,
    out: entries.filter((e) => e.direction === "out").length,
    moved: delivered.reduce((sum, e) => sum + (e.usd ?? 0), 0),
    qieDelivered: delivered.reduce((sum, e) => sum + e.qieOut, 0),
    releaseMedian: median(entries.map((e) => e.releaseSeconds).filter((s): s is number => s !== null)),
    chains: [...chains].map(([chainId, n]) => ({ chainId, ...n })),
  };
}

/** What the page receives: the row without the server's totals inputs and search string. */
function publicRow(e: Entry): TransferRowView {
  return { id: e.id, at: e.at, direction: e.direction, status: e.status, cancelled: false, waitingOnSender: e.waitingOnSender, from: e.from, to: e.to, route: e.route };
}

export interface LedgerQuery {
  q?: string;
  dir?: "in" | "out" | "local";
  chain?: number;
  status?: ExplorerStatus;
  page?: number;
}

/** One page of the matching transfers, plus the counts each filter offers (computed before that filter applies). */
export function queryLedger(entries: Entry[], query: LedgerQuery) {
  const q = query.q?.trim().toLowerCase();
  const searched = q ? entries.filter((e) => e.match.includes(q)) : entries;
  const byDir = query.dir ? searched.filter((e) => e.direction === query.dir) : searched;
  const byChain = query.chain ? byDir.filter((e) => e.from.chainId === query.chain || e.to.chainId === query.chain) : byDir;
  const rows = query.status ? byChain.filter((e) => e.status === query.status) : byChain;

  const chainCounts = new Map<number, number>();
  for (const e of byDir) {
    for (const id of new Set([e.from.chainId, e.to.chainId])) chainCounts.set(id, (chainCounts.get(id) ?? 0) + 1);
  }
  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const page = Math.min(Math.max(1, query.page ?? 1), pages);
  return {
    rows: rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map(publicRow),
    total: rows.length,
    page,
    pages,
    pageSize: PAGE_SIZE,
    counts: {
      all: searched.length,
      in: searched.filter((e) => e.direction === "in").length,
      out: searched.filter((e) => e.direction === "out").length,
      local: searched.filter((e) => e.direction === "local").length,
    },
    chains: [...chainCounts].map(([id, n]) => ({ id, n })).sort((a, b) => b.n - a.n),
    statuses: STATUSES.map((id) => ({ id, n: byChain.filter((e) => e.status === id).length })),
  };
}
