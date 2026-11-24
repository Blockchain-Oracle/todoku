import { infiniteQueryOptions, keepPreviousData, queryOptions } from "@tanstack/react-query";
import { parseEther } from "viem";

import { BILLS, POLLING, REWARDS } from "@/config/constants";
import type { VerifyResult } from "@/lib/bills";
import type { PlanView } from "@/lib/plans";
import type { Beneficiary, Prefill } from "@/server/beneficiaries";
import type { DemoLineInfo } from "@/server/demo-line";
import type { HistoryFilter, HistoryPage } from "@/server/orders/history";
import type { OrderView } from "@/server/orders/view";
import type { RewardsSummary } from "@/server/rewards";
import type { DeliveryVault } from "@/server/providers/vtpass/outcome";
import type { AgentDashboard, AgentProfile, Qualification, SaleItem, ShopReceipts } from "@/server/agents";
import type { DropDetail, DropListItem, DropPublic } from "@/server/drops";
import type { LoanPlan } from "@/server/lend";
import type { PayLinkView } from "@/server/pay-links";
import type { TelegramStatus } from "@/server/telegram/api";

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
    // A filter change keeps the old list on screen until the new one arrives, instead of flashing a skeleton.
    placeholderData: keepPreviousData,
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

const NOT_CHECKED: Omit<VerifyResult, "problem"> = {
  ok: false,
  holderName: null,
  address: null,
  minimumAmount: null,
  arrears: null,
  outstanding: null,
  canVend: null,
  status: null,
  dueDate: null,
  currentBouquet: null,
  currentBouquetCode: null,
  renewalAmount: null,
  balance: null,
};

/**
 * Verify before pay (C2): who a meter, smartcard or JAMB profile belongs to. Asked once the number is complete;
 * an answer is good for a few minutes. Problems come back as data (the card shows them), never as errors.
 */
export const verifyQuery = (input: { serviceId: string; number: string; type?: string; enabled: boolean }) =>
  queryOptions({
    queryKey: ["verify", input.serviceId, input.type ?? null, input.number],
    queryFn: async (): Promise<VerifyResult> => {
      try {
        const response = await fetch("/api/verify", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ service: input.serviceId, number: input.number, type: input.type }),
        });
        const json = (await response.json().catch(() => null)) as Partial<VerifyResult> | null;
        if (response.ok && json) return { ...NOT_CHECKED, problem: null, ...json };
        return { ...NOT_CHECKED, problem: json?.problem ?? "provider_unavailable" };
      } catch {
        // Offline or the request died: the card offers a retry instead of spinning.
        return { ...NOT_CHECKED, problem: "provider_unavailable" };
      }
    },
    enabled: input.enabled,
    // A good answer is reused for a few minutes; a problem is asked again next time.
    staleTime: (query) => (query.state.data?.ok ? BILLS.verifyCacheSeconds * 1000 : 0),
    retry: false,
    refetchOnWindowFocus: false,
  });

/** The token, key-change codes or PINs of a delivered order: only for the signed-in wallet that paid. */
export const secretQuery = (orderId: string, wallet: string | undefined, enabled: boolean) =>
  queryOptions({
    queryKey: ["order-secret", orderId, wallet?.toLowerCase()],
    queryFn: () => getPrivateJson<DeliveryVault>(`/api/orders/${orderId}/secret`),
    enabled: enabled && Boolean(wallet),
    retry: noRetryWhenSignedOut,
    staleTime: Number.POSITIVE_INFINITY,
  });

/** The signed-in wallet's cashback, referrals and tier (C12, C21). */
export const rewardsQuery = (wallet: string | undefined, enabled: boolean) =>
  queryOptions({
    queryKey: ["rewards", wallet?.toLowerCase()],
    queryFn: () => getPrivateJson<RewardsSummary>("/api/rewards"),
    enabled: enabled && Boolean(wallet),
    retry: noRetryWhenSignedOut,
    staleTime: 15_000,
    // A payout lands within a minute of delivery: keep the page fresh while something is on its way.
    refetchInterval: (query) =>
      query.state.data && BigInt(query.state.data.pending.wei) >= parseEther(String(REWARDS.minPayoutQie)) ? 10_000 : false,
  });


// ── Agent and shop mode (C10) ───────────────────────────────────────────────────────────────────

export interface AgentResponse {
  qualification: Qualification;
  profile: AgentProfile | null;
  discountShare: number;
  shopShare: number;
}

/** Where the signed-in wallet stands as an agent: qualified or not, and its shop once it has one. */
export const agentQuery = (wallet: string | undefined, enabled: boolean) =>
  queryOptions({
    queryKey: ["agent", wallet?.toLowerCase()],
    queryFn: () => getPrivateJson<AgentResponse>("/api/agent"),
    enabled: enabled && Boolean(wallet),
    retry: noRetryWhenSignedOut,
    staleTime: 60_000,
  });

/** Today's sales by Lagos day and the recent ones; refreshed every 30 s while open (plan: `agent day`). */
export const agentDashboardQuery = (wallet: string | undefined, enabled: boolean) =>
  queryOptions({
    queryKey: ["agent-dashboard", wallet?.toLowerCase()],
    queryFn: () => getPrivateJson<AgentDashboard>("/api/agent/dashboard"),
    enabled: enabled && Boolean(wallet),
    retry: noRetryWhenSignedOut,
    staleTime: 15_000,
    refetchInterval: 30_000,
  });

const BATCH_FINAL = new Set(["released", "delivered", "refunded", "reclaimed", "delivered_after_refund", "expired"]);

/** A bulk sale, a status per line: polled every 2 s until every line is final. */
export const batchQuery = (batchId: string, wallet: string | undefined, enabled: boolean) =>
  queryOptions({
    queryKey: ["batch", batchId, wallet?.toLowerCase()],
    queryFn: () => getPrivateJson<{ batchId: string; lines: SaleItem[] }>(`/api/agent/batches/${batchId}`),
    enabled: enabled && Boolean(wallet),
    retry: noRetryWhenSignedOut,
    refetchInterval: (query) =>
      query.state.data && query.state.data.lines.every((l) => BATCH_FINAL.has(l.status)) ? false : POLLING.orderStatusMs,
  });

/** Shop receipts to print: the orders, the private customer notes and any tokens (the paying agent only). */
export const shopReceiptsQuery = (ids: string[], wallet: string | undefined, enabled: boolean) =>
  queryOptions({
    queryKey: ["shop-receipts", ids.join(","), wallet?.toLowerCase()],
    queryFn: () => getPrivateJson<ShopReceipts>(`/api/agent/receipts?ids=${ids.join(",")}`),
    enabled: enabled && Boolean(wallet) && ids.length > 0,
    retry: noRetryWhenSignedOut,
    staleTime: 10_000,
  });

// ── Drops (C13) ──────────────────────────────────────────────────────────────────────────────────

/** A drop as anyone sees it, plus every claim for its signed-in funder. Refreshes while it's live. */
export const dropQuery = (id: string, signedIn = false) =>
  queryOptions({
    queryKey: ["drop", id, signedIn],
    queryFn: () => getPrivateJson<{ drop: DropPublic; detail: DropDetail | null }>(`/api/drops/${id}`),
    refetchInterval: (query) => (query.state.data?.drop.status === "ended" || query.state.data?.drop.status === "lapsed" ? false : 5_000),
  });

export const dropsQuery = (wallet: string | undefined, signedIn: boolean) =>
  queryOptions({
    queryKey: ["drops", wallet?.toLowerCase()],
    queryFn: () => getPrivateJson<{ drops: DropListItem[] }>("/api/drops"),
    enabled: Boolean(wallet) && signedIn,
    retry: noRetryWhenSignedOut,
    staleTime: 10_000,
  });

/** The claim this wallet already has on a drop, if any. */
export const dropClaimQuery = (id: string, wallet: string | undefined) =>
  queryOptions({
    queryKey: ["drop-claim", id, wallet?.toLowerCase()],
    queryFn: () => getJson<{ claim: { status: string } | null }>(`/api/drops/${id}/claim?wallet=${wallet}`),
    enabled: Boolean(wallet),
  });


// ── Borrow to pay (C11) ─────────────────────────────────────────────────────────────────────────

/**
 * What borrowing `needQusdc` on QIELend takes for this wallet. Asked when the loan sheet opens and again after every
 * step the wallet signs (the chain moves, not the server). Kept fresh while open: the price and pool change.
 */
export const loanQuery = (address: string | undefined, needQusdc: bigint | undefined, enabled: boolean) =>
  queryOptions({
    queryKey: ["loan", address?.toLowerCase(), needQusdc?.toString()],
    queryFn: () => getJson<LoanPlan>(`/api/loan?address=${address}&need=${needQusdc}`),
    enabled: enabled && Boolean(address) && needQusdc !== undefined,
    // A re-priced bill moves the amount a little: keep showing the last answer while the new one loads.
    placeholderData: keepPreviousData,
    staleTime: 15_000,
    refetchInterval: 30_000,
    refetchIntervalInBackground: false,
  });

// ── Pay-for-me (C16) ────────────────────────────────────────────────────────────────────────────

/** A pay link: watched while open, so the asker sees "Paid by …" without reloading. */
export const payLinkQuery = (id: string, initial?: PayLinkView) =>
  queryOptions({
    queryKey: ["pay-link", id],
    queryFn: () => getJson<PayLinkView>(`/api/pay-links/${id}`),
    initialData: initial,
    staleTime: 5_000,
    refetchInterval: (query) => (query.state.data?.status === "open" ? 5_000 : false),
    refetchIntervalInBackground: false,
  });

// ── Telegram (C15) ──────────────────────────────────────────────────────────────────────────────

/** Whether the bot is set up and the signed-in wallet is connected; watched while a connect link is open. */
export const telegramQuery = (wallet: string | undefined, waiting: boolean) =>
  queryOptions({
    queryKey: ["telegram", wallet?.toLowerCase()],
    queryFn: () => getJson<TelegramStatus>("/api/telegram"),
    staleTime: 60_000,
    refetchInterval: waiting ? 2_000 : false,
  });

export interface ConnectedApp {
  id: string;
  label: string;
  connectedAt: string;
  lastUsedAt: string | null;
}

/** AI apps connected to the signed-in wallet through Todoku's agent sign-in (S13b). */
export const connectedAppsQuery = (wallet: string | undefined, signedIn: boolean) =>
  queryOptions({
    queryKey: ["connected-apps", wallet?.toLowerCase()],
    queryFn: async () => (await getPrivateJson<{ apps: ConnectedApp[] }>("/api/account/connections")).apps,
    enabled: Boolean(wallet) && signedIn,
    retry: noRetryWhenSignedOut,
    staleTime: 30_000,
  });

export interface AbroadInfo {
  open: boolean;
  countries: {
    code: "KE" | "GH";
    name: string;
    currency: string;
    dial: string;
    carriers: { serviceId: string; name: string; shortName: string; logo: string | null }[];
  }[];
}

/** Airtime abroad (S14): whether it's open here, and its countries and carriers. */
export const abroadQuery = () =>
  queryOptions({
    queryKey: ["abroad"],
    queryFn: () => getJson<AbroadInfo>("/api/abroad"),
    staleTime: 60_000,
  });

/** A carrier's live limits from Fonbnk (smallest, largest, step). */
export const abroadLimitsQuery = (serviceId: string | null) =>
  queryOptions({
    queryKey: ["abroad-limits", serviceId],
    queryFn: async () => (await getJson<{ limits: { min: number; max: number; step: number } }>(`/api/abroad?serviceId=${serviceId}`)).limits,
    enabled: Boolean(serviceId),
    staleTime: 5 * 60_000,
  });
