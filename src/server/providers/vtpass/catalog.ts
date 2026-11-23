import { BILLS } from "@/config/constants";

import { vtpass } from "./client";

/**
 * Plans (data bundles, TV bouquets, exam PIN types) and verify-before-pay (add-on 1), from VTpass.
 * rails-integration.md §1.4–1.5: variations carry `variation_code`, `name`, `variation_amount`, `fixedPrice`;
 * merchant-verify returns `Customer_Name` (sometimes `Customer_name`), `Address`, `Min_Purchase_Amount`,
 * `Customer_Arrears`, `Can_Vend`, and for TV `Status`, `Due_Date`, `Current_Bouquet`, `Renewal_Amount`.
 */

export interface Plan {
  code: string;
  name: string;
  amount: number;
  fixedPrice: boolean;
}

const PLAN_CACHE_MS = 10 * 60 * 1000;
type PlanCache = Map<string, { at: number; plans: Plan[] }>;
const globals = globalThis as unknown as { __todokuPlanCache?: PlanCache };
const planCache: PlanCache = (globals.__todokuPlanCache ??= new Map());

export async function getPlans(providerServiceId: string): Promise<Plan[]> {
  const cached = planCache.get(providerServiceId);
  if (cached && Date.now() - cached.at < PLAN_CACHE_MS) return cached.plans;

  const response = await vtpass.variations(providerServiceId);
  const content = (response.body as { content?: Record<string, unknown> } | null)?.content;
  const list = (content?.variations ?? content?.varations) as Array<Record<string, unknown>> | undefined;
  if (!Array.isArray(list)) throw new Error(`No plans returned for ${providerServiceId}`);

  const plans = list
    .map((v) => ({
      code: String(v.variation_code ?? ""),
      name: String(v.name ?? ""),
      amount: Number(v.variation_amount),
      fixedPrice: String(v.fixedPrice ?? "").toLowerCase() === "yes",
    }))
    .filter((p) => p.code && Number.isFinite(p.amount));
  planCache.set(providerServiceId, { at: Date.now(), plans });
  return plans;
}

/** Drop a service's cached plans (VTpass `variations-update` webhook). */
export function invalidatePlans(providerServiceId: string): void {
  planCache.delete(providerServiceId);
}

export interface VerifiedRecipient {
  ok: boolean;
  holderName: string | null;
  address: string | null;
  minimumAmount: number | null;
  arrears: number | null;
  /** Postpaid: what the account owes the DisCo. */
  outstanding: number | null;
  canVend: boolean | null;
  /** TV: ACTIVE, SUSPENDED, …; null when the provider doesn't say. */
  status: string | null;
  /** TV: when the subscription runs out, as YYYY-MM-DD. */
  dueDate: string | null;
  currentBouquet: string | null;
  currentBouquetCode: string | null;
  renewalAmount: number | null;
  /** StarTimes: money left on the decoder's wallet. */
  balance: number | null;
  /** Why verification failed, in our own words. */
  problem: "not_found" | "cannot_vend" | "provider_unavailable" | null;
}

function pick(content: Record<string, unknown>, ...keys: string[]): unknown {
  for (const key of keys) if (content[key] !== undefined && content[key] !== null && content[key] !== "") return content[key];
  return null;
}

function num(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(String(value).replace(/[^0-9.\-]/g, ""));
  return Number.isFinite(n) ? n : null;
}

function text(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  const s = String(value).trim();
  return s && !/^n\/?a$/i.test(s) ? s : null;
}

const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

/** DStv answers "2025-02-06T00:00:00", GOtv "02-FEB-25": both → "2025-02-06". */
export function normalizeDueDate(raw: unknown): string | null {
  const value = text(raw);
  if (!value) return null;
  const iso = value.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const dmy = value.match(/^(\d{1,2})[-\s/]([A-Za-z]{3})[-\s/](\d{2,4})$/);
  if (dmy) {
    const month = MONTHS.indexOf(dmy[2].toUpperCase());
    if (month < 0) return null;
    const year = dmy[3].length === 2 ? 2000 + Number(dmy[3]) : Number(dmy[3]);
    return `${year}-${String(month + 1).padStart(2, "0")}-${dmy[1].padStart(2, "0")}`;
  }
  return null;
}

type VerifyCache = Map<string, { at: number; result: VerifiedRecipient }>;
const verifyGlobals = globalThis as unknown as { __todokuVerifyCache?: VerifyCache };
const verifyCache: VerifyCache = (verifyGlobals.__todokuVerifyCache ??= new Map());

/**
 * Who a meter, smartcard or JAMB profile belongs to, before anyone pays (add-on 1). A good answer is kept for
 * `BILLS.verifyCacheSeconds`, so the quote a moment later doesn't ask VTpass again; failures are never kept.
 */
export async function verifyRecipient(
  providerServiceId: string,
  billersCode: string,
  type?: string,
): Promise<VerifiedRecipient> {
  const key = `${providerServiceId}|${type ?? ""}|${billersCode}`;
  const cached = verifyCache.get(key);
  if (cached && Date.now() - cached.at < BILLS.verifyCacheSeconds * 1000) return cached.result;

  const result = await askVtpass(providerServiceId, billersCode, type);
  if (result.ok) {
    verifyCache.set(key, { at: Date.now(), result });
    if (verifyCache.size > 2_000) verifyCache.delete(verifyCache.keys().next().value!);
  }
  return result;
}

async function askVtpass(providerServiceId: string, billersCode: string, type?: string): Promise<VerifiedRecipient> {
  const empty: VerifiedRecipient = {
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
    problem: null,
  };

  const response = await vtpass.verify(providerServiceId, billersCode, type);
  const body = response.body as { code?: string; content?: Record<string, unknown> } | null;
  if (!response.ok || !body) return { ...empty, problem: "provider_unavailable" };

  // Any other code (biller down, a bad request) says nothing about the number: "try again", never "not found".
  if (body.code !== "000") return { ...empty, problem: "provider_unavailable" };
  const content = body.content ?? {};
  // A wrong number answers code 000 with `error` (and, for meters, WrongBillersCode: true).
  const wrong = String(pick(content, "WrongBillersCode") ?? "").toLowerCase() === "true" || Boolean(content.error);
  const holderName = text(pick(content, "Customer_Name", "Customer_name", "customerName"));
  if (wrong || !holderName) return { ...empty, problem: "not_found" };

  const canVendRaw = pick(content, "Can_Vend");
  const canVend = canVendRaw === null ? null : String(canVendRaw).toLowerCase() === "yes";
  const minimum = num(pick(content, "Min_Purchase_Amount", "Minimum_Amount"));

  return {
    ok: canVend !== false,
    holderName,
    address: text(pick(content, "Address", "Customer_Address")),
    minimumAmount: minimum && minimum > 0 ? minimum : null,
    arrears: num(pick(content, "Customer_Arrears")),
    outstanding: num(pick(content, "Outstanding_Amount")),
    canVend,
    status: text(pick(content, "Status")),
    dueDate: normalizeDueDate(pick(content, "Due_Date")),
    currentBouquet: text(pick(content, "Current_Bouquet")),
    currentBouquetCode: text(pick(content, "Current_Bouquet_Code")),
    renewalAmount: num(pick(content, "Renewal_Amount")),
    balance: num(pick(content, "Balance")),
    problem: canVend === false ? "cannot_vend" : null,
  };
}
