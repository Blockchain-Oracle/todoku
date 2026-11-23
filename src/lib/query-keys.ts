import { infiniteQueryOptions, queryOptions } from "@tanstack/react-query";

import { POLLING } from "@/config/constants";
import type { PlanView } from "@/lib/plans";
import type { Beneficiary, Prefill } from "@/server/beneficiaries";
import type { DemoLineInfo } from "@/server/demo-line";
import type { HistoryFilter, HistoryPage } from "@/server/orders/history";
import type { OrderView } from "@/server/orders/view";

/**
 * Query keys and fetchers in one place (plan: lib/query-keys.ts via queryOptions). Stale times follow the plan:
 * identity 10 min, prices 30 s. Wallet balances are wagmi queries, invalidated after each transaction.
 */

export interface IdentityResponse {
  address: string;
  qieName: string | null;
  isPaidId: boolean;
  verified: boolean;
}

export interface PricesResponse {
  /** Naira per 1 US dollar (market rate the business sells at, before margin). */
  ngnPerUsd: number;
  /** US dollars per 1 QIE, from QIEDEX. */
  qieUsd: number;
  source: { ngn: string; qie: string };
  at: string;
}

async function getJson<T>(url: string): Promise<T> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url} → ${response.status}`);
  return response.json() as Promise<T>;
}

export const identityQuery = (address: string | undefined) =>
  queryOptions({
    queryKey: ["identity", address?.toLowerCase()],
    queryFn: () => getJson<IdentityResponse>(`/api/identity/${address}`),
    enabled: Boolean(address),
    staleTime: 10 * 60_000,
  });

export const plansQuery = (serviceId: string | null) =>
  queryOptions({
    queryKey: ["plans", serviceId],
    queryFn: () => getJson<{ serviceId: string; plans: PlanView[] }>(`/api/plans?service=${serviceId}`),
    enabled: Boolean(serviceId),
    staleTime: 10 * 60_000,
  });

/** The order page's poll: every 2 s until the order reaches a state where nothing more normally happens. */
export const orderQuery = (id: string) =>
  queryOptions({
    queryKey: ["order", id],
    queryFn: () => getJson<OrderView>(`/api/orders/${id}`),
    refetchInterval: (query) => (query.state.data?.terminal ? false : POLLING.orderStatusMs),
  });

/** A signed-out request: the screen shows "Sign in" instead of an error. */
export class SignedOutError extends Error {
  constructor() {
    super("signed_out");
  }
}

async function getPrivateJson<T>(url: string): Promise<T> {
  const response = await fetch(url, { cache: "no-store" });
  if (response.status === 401) throw new SignedOutError();
  if (!response.ok) throw new Error(`${url} → ${response.status}`);
  return response.json() as Promise<T>;
}

const noRetryWhenSignedOut = (count: number, error: Error) => !(error instanceof SignedOutError) && count < 2;

/**
 * The wallet's own orders (C7), newest first, a page at a time. Keyed by the signed-in wallet so another wallet's
 * list is never shown from cache. In-progress rows refresh while the list is open.
 */
export const historyQuery = (wallet: string | undefined, filter: HistoryFilter, kind?: string) =>
  infiniteQueryOptions({
    queryKey: ["history", wallet?.toLowerCase(), filter, kind ?? "all"],
    queryFn: ({ pageParam }) => {
      const params = new URLSearchParams({ filter });
      if (kind) params.set("kind", kind);
      if (pageParam) params.set("cursor", pageParam);
      return getPrivateJson<HistoryPage>(`/api/orders?${params}`);
    },
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
    enabled: Boolean(wallet),
    retry: noRetryWhenSignedOut,
    staleTime: 15_000,
  });

export const beneficiariesQuery = (wallet: string | undefined) =>
  queryOptions({
    queryKey: ["beneficiaries", wallet?.toLowerCase()],
    queryFn: async () => (await getPrivateJson<{ beneficiaries: Beneficiary[] }>("/api/beneficiaries")).beneficiaries,
    enabled: Boolean(wallet),
    retry: noRetryWhenSignedOut,
    staleTime: 60_000,
  });

export const savedForOrderQuery = (orderId: string, enabled: boolean) =>
  queryOptions({
    queryKey: ["beneficiaries", "order", orderId],
    queryFn: async () => (await getPrivateJson<{ saved: boolean }>(`/api/beneficiaries?order=${orderId}`)).saved,
    enabled,
    retry: noRetryWhenSignedOut,
  });

/** "Buy again" (`?again=<orderId>`) or a saved recipient (`?saved=<id>`): the number a pay screen starts with. */
export const prefillQuery = (source: { again?: string | null; saved?: string | null }, enabled: boolean) =>
  queryOptions({
    queryKey: ["prefill", source.again ?? null, source.saved ?? null],
    queryFn: () =>
      getPrivateJson<Prefill>(source.again ? `/api/prefill?order=${source.again}` : `/api/prefill?saved=${source.saved}`),
    enabled: enabled && Boolean(source.again || source.saved),
    retry: noRetryWhenSignedOut,
    staleTime: Number.POSITIVE_INFINITY,
  });

/** Try it from anywhere (C22): whether this deployment has a demo line and VTpass sandbox test numbers. */
export const demoLineQuery = () =>
  queryOptions({
    queryKey: ["demo-line"],
    queryFn: () => getJson<DemoLineInfo>("/api/demo-line"),
    staleTime: 10 * 60_000,
  });

export const pricesQuery = () =>
  queryOptions({
    queryKey: ["prices"],
    queryFn: () => getJson<PricesResponse>("/api/prices"),
    staleTime: 30_000,
    refetchInterval: 60_000,
  });
