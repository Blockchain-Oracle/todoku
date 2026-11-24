import { connection } from "next/server";

import { serviceById } from "@/config/services";
import { airtimeLimits } from "@/server/providers/fonbnk/airtime";
import { abroadCountries, fonbnkOpen } from "@/server/providers/fonbnk/open";

/**
 * GET /api/abroad                       is airtime abroad open (S14), and which countries and carriers
 * GET /api/abroad?serviceId=ke-airtime-… that carrier's live limits (smallest, largest, step) from Fonbnk
 */
export async function GET(request: Request) {
  await connection();
  const open = await fonbnkOpen();
  const serviceId = new URL(request.url).searchParams.get("serviceId");
  if (!serviceId) {
    return Response.json({ open, countries: open ? abroadCountries() : [] }, { headers: { "cache-control": "public, max-age=60" } });
  }
  const service = serviceById(serviceId);
  if (!open || !service || service.provider !== "fonbnk") return Response.json({ error: { code: "not_open" } }, { status: 404 });
  try {
    return Response.json({ limits: await airtimeLimits(service) }, { headers: { "cache-control": "public, max-age=300" } });
  } catch {
    return Response.json({ error: { code: "provider_unavailable" } }, { status: 503 });
  }
}
