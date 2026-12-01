import { formatUnits } from "viem";

import { QIE_CHAIN_ID } from "@/config/qie";
import { findChain } from "@/engine/chains";
import { logoFor } from "@/engine/pairs";
import { LANE_INFO } from "@/engine/route";
import { legState } from "@/engine/legs";
import type { ServerTransfer } from "@/features/flow/api";

/**
 * One transfer as a row: the same words, amounts and status wherever it shows (the explorer, Activity, /t/<id>),
 * computed once from the server's record (rule 3). Pure: the server and the browser both call it.
 */

/** The statuses the server really writes (bug B18: "failed" never happened, so its filter could never match). */
export const STATUSES = ["pending", "waiting", "done", "refunded"] as const;
export type RowStatus = (typeof STATUSES)[number];

/** A chain as a board shows it: a short code, like an airport's (BASE → QIE). */
const CODES: Record<number, string> = { 1: "ETH", 56: "BSC", 8453: "BASE", 42161: "ARB", 10: "OP", 137: "POL", 43114: "AVAX", 1990: "QIE", 792703809: "SOL", 728126428: "TRX", 224235520: "TON", 8253038: "BTC" };
export function chainCode(chainId: number): string {
  return CODES[chainId] ?? (findChain(chainId)?.name ?? "???").slice(0, 4).toUpperCase();
}

export interface RowSide {
  chainId: number;
  symbol: string;
  logo?: string;
  /** Formatted. Null = not known yet (shown as a dash, never a made-up zero). */
  amount: string | null;
  /** A quote, not a landed amount (the transfer is still on its way). */
  estimate?: boolean;
  wrapped?: boolean;
}

export interface TransferRowView {
  id: string;
  at: number;
  /** "local": a swap on QIE itself (both ends on QIE), never counted as into QIE. */
  direction: "in" | "out" | "local";
  status: RowStatus;
  /** Called off by its sender before anything was sent (only its own page shows it). */
  cancelled: boolean;
  /** In progress because the sender has a step to sign (not because anyone else is slow). */
  waitingOnSender: boolean;
  from: RowSide;
  to: RowSide;
  route: string;
}

function amountText(raw: string | null | undefined, decimals: number): string | null {
  if (!raw) return null;
  const n = Number(formatUnits(BigInt(raw), decimals));
  if (!Number.isFinite(n)) return null;
  return n >= 1 ? n.toLocaleString("en-US", { maximumFractionDigits: 4 }) : String(Number(n.toPrecision(4)));
}

/** "waiting": the next step is the sender's signature (Relay filled, or a plan leg sits unsigned past 30 min). */
export function rowStatus(state: ServerTransfer["state"]): RowStatus {
  if (state === "done") return "done";
  if (state === "refunded") return "refunded";
  if (state === "filled" || state === "partial") return "waiting";
  return "pending";
}

const LEG_NAME: Record<string, string> = { relay: "Relay", bridge: "QIE Bridge", unwrap: "Unwrap", wrap: "Wrap", dex: "QIEDEX", "qusdc-mint": "QUSDC vault", "qusdc-redeem": "QUSDC vault", send: "Send" };

export function transferRow(t: ServerTransfer): TransferRowView {
  const status = rowStatus(t.state);
  const plan = t.kind === "plan";
  const toChainId = t.to?.chainId ?? QIE_CHAIN_ID;
  const toSymbol = t.to?.symbol ?? (t.deliver === "wqie" ? "WQIE" : "QIE");
  const toDecimals = t.to?.decimals ?? 18;
  const toToken = t.to?.token ?? "0x0000000000000000000000000000000000000000";
  const direction: TransferRowView["direction"] = t.from.chainId === QIE_CHAIN_ID ? (toChainId === QIE_CHAIN_ID ? "local" : "out") : "in";

  let route: string;
  if (plan) {
    const legs = t.legs ?? [];
    route = legs.map((l) => LEG_NAME[l.kind] ?? l.kind).join(" → ");
  } else {
    const lane = LANE_INFO[t.lane];
    route = `Relay → QIE Bridge · ${lane?.name ?? t.lane}`;
  }

  const toAmount = amountText(t.releasedQie ?? (status === "pending" ? t.quotedQie : null), toDecimals);
  return {
    id: t.id,
    at: new Date(t.createdAt).getTime(),
    direction,
    status,
    cancelled: t.state === "cancelled",
    waitingOnSender:
      status === "pending" &&
      (plan
        ? (() => {
            const states = (t.legs ?? []).map(legState);
            const next = states.findIndex((st) => st !== "landed");
            return next > 0 && states[next] === "pending";
          })()
        : !t.tx.burn && (t.state === "filled" || t.state === "partial")),
    from: { chainId: t.from.chainId, symbol: t.from.symbol, logo: logoFor(t.from.chainId, t.from.token, t.from.symbol), amount: amountText(t.from.amount, t.from.decimals) },
    to: {
      chainId: toChainId,
      symbol: toSymbol,
      logo: logoFor(toChainId, toToken, toSymbol) ?? (toChainId === QIE_CHAIN_ID ? "/tokens/qie.webp" : undefined),
      amount: toAmount,
      estimate: !t.releasedQie && toAmount !== null,
      wrapped: toSymbol === "WQIE",
    },
    route,
  };
}
