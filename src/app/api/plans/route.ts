import { connection } from "next/server";

import { serviceById } from "@/config/services";
import { describePlan } from "@/lib/plans";
import { getPlans } from "@/server/providers/vtpass/catalog";

/**
 * GET /api/plans?service=ng-data-mtn: the provider's live plans for one plan-based service, cheapest first.
 * Plan lists are public on VTpass, so this works before the account keys exist; the server caches them 10 minutes.
 */
export async function GET(request: Request) {
  await connection();
  const service = serviceById(new URL(request.url).searchParams.get("service") ?? "");
  if (!service || !service.planBased) return Response.json({ error: "unknown_service" }, { status: 404 });

  try {
    const plans = (await getPlans(service.providerServiceId))
      .filter((plan) => plan.amount > 0)
      .map(describePlan)
      .sort((a, b) => a.amount - b.amount);
    return Response.json({ serviceId: service.id, plans }, { headers: { "cache-control": "public, max-age=300" } });
  } catch {
    return Response.json({ error: "provider_unavailable" }, { status: 503 });
  }
}
