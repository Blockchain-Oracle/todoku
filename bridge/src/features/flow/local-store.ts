"use client";

import { createStore, del, entries, get, set } from "idb-keyval";

/**
 * In-flight transfers in this browser (no account needed): written after every step, so a closed tab or a reload
 * resumes where it stopped (Hashi's pattern, context/bridge/05 §5.5). The server holds the same transfer by id.
 */

export interface LocalTransfer {
  id: string;
  createdAt: number;
  user: string;
  fromChainId: number;
  fromSymbol: string;
  fromAmount: string;
  fromDecimals: number;
  fromLogo?: string;
  lane: "bsc" | "eth";
  quotedQie: string;
  minQie: string;
  fromToken: string;
  fromUsd: number | null;
  router: "relay" | "lifi";
  requestId: string | null;
  /** Which of the router's source steps are done (by id). */
  doneSteps: string[];
  sourceTx?: string;
  burnTx?: string;
  /** The last state seen, for the resume banner (the server's record is the truth). */
  state: string;
}

const store = typeof indexedDB === "undefined" ? undefined : createStore("todoku-bridge", "transfers");
const KEY = (id: string) => `bridge:t:${id}`;

export async function saveLocal(t: LocalTransfer): Promise<void> {
  if (store) await set(KEY(t.id), t, store).catch(() => undefined);
}

export async function getLocal(id: string): Promise<LocalTransfer | undefined> {
  return store ? get<LocalTransfer>(KEY(id), store).catch(() => undefined) : undefined;
}

export async function listLocal(): Promise<LocalTransfer[]> {
  if (!store) return [];
  const all = await entries<string, LocalTransfer>(store).catch(() => []);
  return all.map(([, v]) => v).sort((a, b) => b.createdAt - a.createdAt);
}

export async function dropLocal(id: string): Promise<void> {
  if (store) await del(KEY(id), store).catch(() => undefined);
}

export function newTransferId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(10));
  return `t_${Array.from(bytes, (b) => b.toString(36).padStart(2, "0")).join("").slice(0, 16)}`;
}
