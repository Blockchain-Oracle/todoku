"use client";

/** The browser's calls to our server for a transfer. The server checks every hash on-chain. */

export interface ServerTransfer {
  id: string;
  state: "started" | "filled" | "burned" | "done" | "refunded" | "failed" | "partial" | "stalled";
  user: string;
  lane: "bsc" | "eth";
  quotedQie: string;
  wqieArrived: string | null;
  burnAmount: string | null;
  releasedQie: string | null;
  nudged: boolean;
  burnedAt: string | null;
  createdAt: string;
  from: { chainId: number; token: string; symbol: string; decimals: number; amount: string; usd: string | null };
  tx: { source: string | null; fill: string | null; burn: string | null; release: string | null; refund: string | null };
}

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { ...init, headers: { "content-type": "application/json", ...(init?.headers ?? {}) } });
  const body = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (!response.ok) throw new Error(body.error ?? `Request failed (${response.status})`);
  return body;
}

export const api = {
  create: (body: unknown) => call<ServerTransfer>("/api/transfers", { method: "POST", body: JSON.stringify(body) }),
  get: (id: string) => call<ServerTransfer>(`/api/transfers/${id}`),
  reportBurn: (id: string, burnTx: string) => call<ServerTransfer>(`/api/transfers/${id}`, { method: "PATCH", body: JSON.stringify({ burnTx }) }),
  drip: (transferId: string) => call<{ ok: true; chainId: number; amountWei: string }>("/api/drip", { method: "POST", body: JSON.stringify({ transferId }) }),
  lanes: () => call<{ bsc: { paused: boolean | null }; eth: { inLeftQie: string | null } }>("/api/lanes?fresh=1"),
};
