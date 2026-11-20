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
  canVend: boolean | null;
  status: string | null;
  dueDate: string | null;
  currentBouquet: string | null;
  renewalAmount: number | null;
  /** Why verification failed, in our own words. */
  problem: "not_found" | "cannot_vend" | "provider_unavailable" | null;
}

function pick(content: Record<string, unknown>, ...keys: string[]): unknown {
  for (const key of keys) if (content[key] !== undefined && content[key] !== null && content[key] !== "") return content[key];
  return null;
}

function num(value: unknown): number | null {
  const n = Number(String(value ?? "").replace(/[^0-9.\-]/g, ""));
  return value === null || value === "" || !Number.isFinite(n) ? null : n;
}

export async function verifyRecipient(
  providerServiceId: string,
  billersCode: string,
  type?: string,
): Promise<VerifiedRecipient> {
  const empty: VerifiedRecipient = {
    ok: false,
    holderName: null,
    address: null,
    minimumAmount: null,
    arrears: null,
    canVend: null,
    status: null,
    dueDate: null,
    currentBouquet: null,
    renewalAmount: null,
    problem: null,
  };

  const response = await vtpass.verify(providerServiceId, billersCode, type);
  const body = response.body as { code?: string; content?: Record<string, unknown> } | null;
  if (!response.ok || !body) return { ...empty, problem: "provider_unavailable" };

  const content = body.content ?? {};
  const wrong = String(pick(content, "WrongBillersCode") ?? "").toLowerCase() === "true" || content.error;
  const holderName = (pick(content, "Customer_Name", "Customer_name", "customerName") as string | null) ?? null;
  if (body.code !== "000" || wrong || !holderName) return { ...empty, problem: "not_found" };

  const canVendRaw = pick(content, "Can_Vend");
  const canVend = canVendRaw === null ? null : String(canVendRaw).toLowerCase() === "yes";

  return {
    ok: canVend !== false,
    holderName,
    address: (pick(content, "Address", "Customer_Address") as string | null) ?? null,
    minimumAmount: num(pick(content, "Min_Purchase_Amount", "Minimum_Amount")),
    arrears: num(pick(content, "Customer_Arrears")),
    canVend,
    status: (pick(content, "Status") as string | null) ?? null,
    dueDate: (pick(content, "Due_Date") as string | null) ?? null,
    currentBouquet: (pick(content, "Current_Bouquet") as string | null) ?? null,
    renewalAmount: num(pick(content, "Renewal_Amount")),
    problem: canVend === false ? "cannot_vend" : null,
  };
}
