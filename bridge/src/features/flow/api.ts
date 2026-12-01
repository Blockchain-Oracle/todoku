"use client";

/** The browser's calls to our server for a transfer. The server checks every hash on-chain. */

export type TransferState = "started" | "filled" | "burned" | "done" | "refunded" | "failed" | "partial" | "stalled" | "cancelled";

export interface ServerTransfer {
  id: string;
  state: TransferState;
  user: string;
  lane: "bsc" | "eth";
  router: "relay" | "lifi" | "debridge";
  requestId: string | null;
  quotedQie: string;
  minQie: string;
  wqieArrived: string | null;
  burnAmount: string | null;
  releasedQie: string | null;
  nudged: boolean;
  burnedAt: string | null;
  createdAt: string;
  updatedAt: string;
  deliver: "qie" | "wqie";
  recipient: string | null;
  /** "lane": anything → native QIE. "plan": every other QIE bridge route, with its legs. */
  kind: "lane" | "plan";
  to: { chainId: number; token: string; symbol: string; decimals: number } | null;
  legs:
    | {
        id: string;
        kind: string;
        chainId: number;
        label: string;
        state: "pending" | "sent" | "landed" | "done";
        tx: string | null;
        arrived?: string;
        target?: { chainId: number; token: string; decimals: number };
        before?: string;
        expect?: string;
        requestId?: string | null;
      }[]
    | null;
  from: { chainId: number; token: string; symbol: string; decimals: number; amount: string; usd: string | null };
  tx: { source: string | null; fill: string | null; burn: string | null; release: string | null; refund: string | null; finish: string | null };
}

/** A last step on QIE (wrap or send) that the user still has to sign after the release. */
export function needsFinish(t: Pick<ServerTransfer, "deliver" | "recipient" | "tx" | "kind">): boolean {
  return t.kind !== "plan" && (t.deliver === "wqie" || Boolean(t.recipient)) && !t.tx.finish;
}

export { ATOMIC_LEGS, legState } from "@/engine/legs";

/** Still moving, or waiting for the user: counts toward "in progress". */
export function isOpen(t: ServerTransfer): boolean {
  if (t.state === "refunded" || t.state === "failed" || t.state === "cancelled") return false;
  if (t.kind === "plan") return t.state !== "done" && Date.now() - new Date(t.createdAt).getTime() < 7 * 86_400_000;
  if (t.state === "done") return needsFinish(t);
  return true;
}

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { ...init, cache: "no-store", headers: { "content-type": "application/json", ...(init?.headers ?? {}) } });
  const body = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (!response.ok) {
    if (body.error) throw new Error(body.error);
    throw new Error(response.status >= 500 ? "Todoku Bridge's server didn't answer. Your money is where the last step left it; try again." : `Request failed (${response.status})`);
  }
  return body;
}

export const api = {
  create: (body: unknown) => call<ServerTransfer>("/api/transfers", { method: "POST", body: JSON.stringify(body) }),
  get: (id: string) => call<ServerTransfer>(`/api/transfers/${id}`),
  /** Call it off (only while nothing was sent; the server checks). */
  cancel: (id: string, user: string) => call<ServerTransfer>(`/api/transfers/${id}`, { method: "PATCH", body: JSON.stringify({ cancel: true, user }) }),
  list: (address: string) => call<{ transfers: ServerTransfer[] }>(`/api/transfers?address=${address}`).then((r) => r.transfers),
  reportBurn: (id: string, burnTx: string) => call<ServerTransfer>(`/api/transfers/${id}`, { method: "PATCH", body: JSON.stringify({ burnTx }) }),
  reportFinish: (id: string, finishTx: string) => call<ServerTransfer>(`/api/transfers/${id}`, { method: "PATCH", body: JSON.stringify({ finishTx }) }),
  drip: (transferId: string) => call<{ ok: true; chainId: number; amountWei: string }>("/api/drip", { method: "POST", body: JSON.stringify({ transferId }) }),
  /** Gas before a step the person signs, proved by the token that step spends (a source chain, or a step on QIE). */
  cover: (body: { steps: import("@/config/gas").CoverStep[]; chainId: number; user: string; token: string }) =>
    call<{ ok: true; chainId: number; amountWei: string }>("/api/drip", { method: "POST", body: JSON.stringify(body) }),
  /** A Relay deposit address for "send from an exchange or another wallet" (A3). */
  depositAddress: (body: { from: { chainId: number; address: string }; amount: string; user: string; slippageBps: number | null }) =>
    call<{ address: string; requestId: string; wqieOut: string; wqieMin: string; usdIn: number | null }>("/api/quote/deposit", { method: "POST", body: JSON.stringify(body) }),
  /** Hand Relay a signed gasless-USDC message; any transaction steps it answers with come next. */
  permit: (body: { endpoint: string; body: Record<string, unknown>; signature: string }) =>
    call<{ steps: import("@/engine/routers/types").RouterStep[] }>("/api/relay/permit", { method: "POST", body: JSON.stringify(body) }),
  lanes: () => call<{ bsc: { paused: boolean | null }; eth: { inLeftQie: string | null } }>("/api/lanes?fresh=1"),
  /** A plan leg: `sent` with its tx (and what it should bring), or `landed` with what arrived. */
  reportLeg: (
    id: string,
    leg: string,
    body: {
      tx: string | null;
      arrived?: string;
      final?: boolean;
      before?: string;
      expect?: string;
      requestId?: string | null;
      target?: { chainId: number; token: string; decimals: number };
    },
  ) => call<ServerTransfer>(`/api/transfers/${id}`, { method: "PATCH", body: JSON.stringify({ leg, ...body }) }),
  relayQuote: (body: { from: { chainId: number; address: string }; to: { chainId: number; address: string }; amount: string; user: string; origin?: string; recipient?: string | null; slippageBps: number | null }) =>
    call<{ steps: import("@/engine/routers/types").RouterStep[]; requestId: string | null; amountOut?: string }>("/api/quote/relay", { method: "POST", body: JSON.stringify(body) }),
  qieName: (name: string) => call<{ address: string | null }>(`/api/qie-id?name=${encodeURIComponent(name)}`),
  /** A QIEDEX swap on QIE, built for the user's wallet (the approval first when one is needed). */
  dexSwap: (body: { tokenIn: string; tokenOut: string; amount: string; user: string; slippageBps: number }) =>
    call<{ amountOut: string; minAmountOut: string; approval: { to: string; data: string; value: string } | null; tx: { to: string; data: string; value: string } }>("/api/dex/swap", {
      method: "POST",
      body: JSON.stringify(body),
    }),
};
