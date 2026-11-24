/**
 * The bill catalogue: what Todoku sells, through which provider, and the provider's commission (our margin).
 * VTpass serviceIDs and commission rates: context/build/rails-integration.md §1.5 and §1.9 (read 2026-11-20).
 * Live plan lists (data bundles, TV bouquets, exam PIN types) come from the provider at runtime.
 * Logos and airtime minimums: VTpass's public catalogue (`services?identifier=airtime|data|tv-subscription|
 * electricity-bill`, read 2026-11-21), the same product images VTpass shows its resellers. Electricity minimums:
 * the live catalogue's `minimium_amount`, read 2026-11-23 (a meter's own `Min_Purchase_Amount` can be higher).
 * DisCo coverage: each DisCo's VTpass documentation page (rails-integration.md §1.5).
 */

export type ServiceKind = "airtime" | "data" | "electricity" | "tv" | "exam";
export type Country = "NG" | "KE" | "GH" | "ZA";

/** The currency a country's bills are priced in. */
export const COUNTRY_CURRENCY: Readonly<Record<Country, "NGN" | "KES" | "GHS" | "ZAR">> = {
  NG: "NGN",
  KE: "KES",
  GH: "GHS",
  ZA: "ZAR",
};
export type ProviderId = "vtpass" | "fonbnk";

export interface ServiceEntry {
  /** Our id, stable across providers. */
  id: string;
  kind: ServiceKind;
  country: Country;
  provider: ProviderId;
  /** The provider's id for this product (VTpass `serviceID`). */
  providerServiceId: string;
  /** Operator / biller name shown to users. */
  name: string;
  /** Short operator name for chips. */
  shortName: string;
  /** Logo file in /public/logos, or null for a monogram tile. */
  logo: string | null;
  /** Provider commission as a fraction of the face value (our gross margin). */
  commission: number;
  /** Optional cap on the commission, in local currency. */
  commissionCap?: number;
  /** The recipient field the user fills in. */
  recipient: "phone" | "meter" | "smartcard" | "jamb_profile" | "none";
  /** True when the product returns a token or PIN that must exist before the order counts as delivered. */
  requiresSecret: boolean;
  /** True when the provider can verify the recipient's name before payment. */
  verifiable: boolean;
  /** True when the price comes from a plan (variation) instead of a free amount. */
  planBased: boolean;
  /** Smallest free amount the provider accepts, in local currency (VTpass `minimium_amount`). */
  minLocal?: number;
  /** Flat provider commission per order (exam PINs), in local currency. */
  commissionFlat?: number;
  /** Where a DisCo serves, so people pick the right one. */
  areas?: string;
}

const airtime = (
  id: string,
  serviceId: string,
  name: string,
  logo: string | null,
  commission: number,
  minLocal?: number,
): ServiceEntry => ({
  id: `ng-airtime-${id}`,
  kind: "airtime",
  country: "NG",
  provider: "vtpass",
  providerServiceId: serviceId,
  name,
  shortName: name === "T2 (9mobile)" ? "T2" : name,
  logo,
  commission,
  recipient: "phone",
  requiresSecret: false,
  verifiable: false,
  planBased: false,
  minLocal,
});

const data = (id: string, serviceId: string, name: string, logo: string | null, commission: number): ServiceEntry => ({
  ...airtime(id, serviceId, name, logo, commission),
  id: `ng-data-${id}`,
  kind: "data",
  planBased: true,
});

const disco = (
  id: string,
  serviceId: string,
  name: string,
  shortName: string,
  commission: number,
  minLocal: number,
  areas: string,
  commissionCap?: number,
): ServiceEntry => ({
  id: `ng-power-${id}`,
  kind: "electricity",
  country: "NG",
  provider: "vtpass",
  providerServiceId: serviceId,
  name,
  shortName,
  logo: `disco/${id}.png`,
  commission,
  commissionCap,
  recipient: "meter",
  requiresSecret: true, // prepaid meters; postpaid orders override this per order (no token is issued)
  verifiable: true,
  planBased: false,
  minLocal,
  areas,
});

const tv = (id: string, serviceId: string, name: string, logo: string | null, commission: number): ServiceEntry => ({
  id: `ng-tv-${id}`,
  kind: "tv",
  country: "NG",
  provider: "vtpass",
  providerServiceId: serviceId,
  name,
  shortName: name,
  logo,
  commission,
  recipient: serviceId === "showmax" ? "phone" : "smartcard",
  requiresSecret: false,
  verifiable: serviceId !== "showmax",
  planBased: true,
});

/**
 * Airtime outside Nigeria through Fonbnk (S14): bought from Todoku's Fonbnk USD balance and priced from Fonbnk's own
 * quote, so there is no commission (Fonbnk's fee is in the price). `providerServiceId` is Fonbnk's carrier code.
 * South Africa is left out: Fonbnk asks for the recipient's KYC there, which a top-up can't collect.
 */
const fonbnkAirtime = (country: "KE" | "GH", carrier: string, name: string, logo: string | null): ServiceEntry => ({
  id: `${country.toLowerCase()}-airtime-${carrier.replace(/_/g, "")}`,
  kind: "airtime",
  country,
  provider: "fonbnk",
  providerServiceId: `${country.toLowerCase()}_${carrier}`,
  name,
  shortName: name.replace(/ (Kenya|Ghana)$/, ""),
  logo,
  commission: 0,
  recipient: "phone",
  requiresSecret: false,
  verifiable: false,
  planBased: false,
});

export const SERVICES: readonly ServiceEntry[] = [
  airtime("mtn", "mtn", "MTN", "mtn.png", 0.03, 10),
  airtime("airtel", "airtel", "Airtel", "airtel.png", 0.034, 50),
  airtime("glo", "glo", "Glo", "glo.png", 0.04, 10),
  airtime("9mobile", "etisalat", "T2 (9mobile)", "9mobile.png", 0.04, 5),
  fonbnkAirtime("KE", "safaricom", "Safaricom", null),
  fonbnkAirtime("KE", "airtel", "Airtel Kenya", "airtel.png"),
  fonbnkAirtime("KE", "telkom", "Telkom Kenya", null),
  fonbnkAirtime("GH", "mtn", "MTN Ghana", "mtn.png"),
  // Vodafone Ghana is Telecel now; Fonbnk's code still says vodafone.
  fonbnkAirtime("GH", "vodafone", "Telecel Ghana", null),
  fonbnkAirtime("GH", "airtel_tigo", "AT Ghana", null),

  data("mtn", "mtn-data", "MTN", "mtn.png", 0.03),
  data("airtel", "airtel-data", "Airtel", "airtel.png", 0.034),
  data("glo", "glo-data", "Glo", "glo.png", 0.04),
  data("9mobile", "etisalat-data", "T2 (9mobile)", "9mobile.png", 0.04),

  disco("ikedc", "ikeja-electric", "Ikeja Electric", "IKEDC", 0.01, 100, "Ikeja, Ikorodu, Oshodi, Shomolu, Abule Egba, Akowonjo", 1_500),
  disco("ekedc", "eko-electric", "Eko Electric", "EKEDC", 0.01, 1_000, "Lagos Island, Lekki, Ajah, Apapa, Festac, Ojo, Mushin, Orile"),
  disco("aedc", "abuja-electric", "Abuja Electric", "AEDC", 0.012, 900, "FCT Abuja, Kogi, Niger, Nasarawa", 1_300),
  disco("kedco", "kano-electric", "Kano Electric", "KEDCO", 0.01, 500, "Kano, Katsina, Jigawa"),
  disco("phed", "portharcourt-electric", "Port Harcourt Electric", "PHED", 0.011, 200, "Rivers, Bayelsa, Cross River, Akwa Ibom"),
  disco("jed", "jos-electric", "Jos Electric", "JED", 0.009, 1_000, "Plateau, Bauchi, Benue, Gombe"),
  disco("ibedc", "ibadan-electric", "Ibadan Electric", "IBEDC", 0.011, 2_000, "Oyo, Ogun, Osun, Kwara"),
  disco("kaedco", "kaduna-electric", "Kaduna Electric", "KAEDCO", 0.015, 1_100, "Kaduna, Kebbi, Sokoto, Zamfara"),
  disco("eedc", "enugu-electric", "Enugu Electric", "EEDC", 0.014, 1_000, "Enugu, Anambra, Ebonyi, Imo, Abia"),
  disco("bedc", "benin-electric", "Benin Electric", "BEDC", 0.015, 500, "Edo, Delta, Ondo, Ekiti"),
  disco("aba", "aba-electric", "Aba Power", "ABA", 0.017, 100, "Aba, Abia"),
  disco("yedc", "yola-electric", "Yola Electric", "YEDC", 0.012, 500, "Adamawa, Taraba, Borno, Yobe"),

  tv("dstv", "dstv", "DStv", "dstv.png", 0.015),
  tv("gotv", "gotv", "GOtv", "gotv.png", 0.015),
  tv("startimes", "startimes", "StarTimes", "startimes.png", 0.02),
  tv("showmax", "showmax", "Showmax", "showmax.png", 0),

  {
    id: "ng-exam-waec",
    kind: "exam",
    country: "NG",
    provider: "vtpass",
    providerServiceId: "waec",
    name: "WAEC result checker",
    shortName: "WAEC",
    logo: "waec.png",
    commission: 0,
    // VTpass pays a flat amount per order, whatever the number of PINs (sandbox 2026-11-23: ₦100 on 1, 2 and 3 PINs).
    commissionFlat: 100,
    recipient: "none",
    requiresSecret: true,
    verifiable: false,
    planBased: true,
  },
  {
    id: "ng-exam-jamb",
    kind: "exam",
    country: "NG",
    provider: "vtpass",
    providerServiceId: "jamb",
    name: "JAMB e-PIN",
    shortName: "JAMB",
    logo: "jamb.png",
    commission: 0,
    commissionFlat: 100,
    recipient: "jamb_profile",
    requiresSecret: true,
    verifiable: true,
    planBased: true,
  },
];

export function serviceById(id: string): ServiceEntry | undefined {
  return SERVICES.find((s) => s.id === id);
}

/**
 * Nigerian mobile prefixes → network. A default the user can override, because ported numbers keep their old
 * prefix. Source: AbaPay `src/lib/phoneNetwork.ts` (MIT, github.com/investorphem/AbaPay @ d6632ce), the table it
 * runs in production; see THIRD_PARTY_NOTICES.md.
 */
export type NgNetwork = "mtn" | "airtel" | "glo" | "9mobile";

export const NG_NETWORK_PREFIXES: Readonly<Record<NgNetwork, readonly string[]>> = {
  mtn: ["0803", "0806", "0810", "0813", "0814", "0816", "0903", "0906", "0913", "0916", "0703", "0706"],
  airtel: ["0802", "0808", "0812", "0902", "0907", "0912", "0701", "0708"],
  glo: ["0805", "0807", "0811", "0905", "0705", "0915"],
  "9mobile": ["0809", "0817", "0818", "0908", "0909"],
};

/** The network a Nigerian number's first four digits belong to, or null when unknown or too short. */
export function ngNetworkForPhone(phone: string): NgNetwork | null {
  const digits = phone.replace(/\D/g, "");
  const local = digits.startsWith("234") ? `0${digits.slice(3)}` : digits;
  if (local.length < 4) return null;
  const prefix = local.slice(0, 4);
  for (const [network, list] of Object.entries(NG_NETWORK_PREFIXES) as [NgNetwork, readonly string[]][]) {
    if (list.includes(prefix)) return network;
  }
  return null;
}
