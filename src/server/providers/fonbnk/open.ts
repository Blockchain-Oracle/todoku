import { SERVICES } from "@/config/services";
import { GuardError, assertNotPaused } from "@/server/orders/guards";

import { FONBNK_COUNTRIES, type FonbnkCountry, isFonbnkCountry } from "./airtime";
import { isFonbnkConfigured } from "./client";

/** Airtime abroad is offered only when Fonbnk's keys are set and nobody has switched it (or airtime) off. */
export async function fonbnkOpen(): Promise<boolean> {
  if (!isFonbnkConfigured()) return false;
  try {
    await assertNotPaused(["global", "provider:fonbnk", "kind:airtime"]);
    return true;
  } catch (error) {
    if (error instanceof GuardError) return false;
    throw error;
  }
}

export interface AbroadCountry {
  code: FonbnkCountry;
  name: string;
  currency: string;
  dial: string;
  carriers: { serviceId: string; name: string; shortName: string; logo: string | null }[];
}

/** The countries and carriers the app offers for airtime abroad, from the catalogue. */
export function abroadCountries(): AbroadCountry[] {
  return (Object.keys(FONBNK_COUNTRIES) as FonbnkCountry[]).map((code) => ({
    code,
    name: FONBNK_COUNTRIES[code].name,
    currency: FONBNK_COUNTRIES[code].currency,
    dial: FONBNK_COUNTRIES[code].dial,
    carriers: SERVICES.filter((s) => s.provider === "fonbnk" && isFonbnkCountry(s.country) && s.country === code).map((s) => ({
      serviceId: s.id,
      name: s.name,
      shortName: s.shortName,
      logo: s.logo,
    })),
  }));
}
