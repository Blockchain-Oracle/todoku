import { queryOptions } from "@tanstack/react-query";

import { POLLING } from "@/config/constants";
import type { PlanView } from "@/lib/plans";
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

export const pricesQuery = () =>
  queryOptions({
    queryKey: ["prices"],
    queryFn: () => getJson<PricesResponse>("/api/prices"),
    staleTime: 30_000,
    refetchInterval: 60_000,
  });
