import { DEMO_LINE } from "@/config/constants";
import { serverEnv } from "@/config/env";
import { type ServiceEntry, serviceById } from "@/config/services";
import { last4 } from "@/server/crypto/pii";
import { normalizeNgPhone } from "@/lib/phone";

/**
 * Try it from anywhere (C22, D28). Judges and anyone without a Nigerian number gift ₦100 of airtime to one fixed
 * Todoku line: a real order, a real delivery and a real release on QIE. The number lives only in the server's
 * environment (`DEMO_LINE`); the app shows its network and last four digits.
 */

export interface DemoLine {
  service: ServiceEntry;
  number: string;
}

export function demoLine(): DemoLine | null {
  const raw = serverEnv().DEMO_LINE;
  if (!raw) return null;
  const [serviceId, number] = raw.split(":");
  const service = serviceById(serviceId);
  if (!service || service.kind !== "airtime") return null;
  return { service, number: normalizeNgPhone(number) };
}

export interface DemoLineInfo {
  line: {
    service: { id: string; name: string; shortName: string; logo: string | null };
    last4: string;
    amountLocal: number;
  } | null;
  /** VTpass sandbox: the test numbers that always deliver, stay pending or fail are on offer too. */
  sandbox: boolean;
  sandboxOutcomes: { number: string; label: string }[];
}

export function demoLineInfo(): DemoLineInfo {
  const line = demoLine();
  const sandbox = serverEnv().VTPASS_ENV === "sandbox";
  return {
    line: line
      ? {
          service: {
            id: line.service.id,
            name: line.service.name,
            shortName: line.service.shortName,
            logo: line.service.logo,
          },
          last4: last4(line.number),
          amountLocal: DEMO_LINE.amountLocal,
        }
      : null,
    sandbox,
    sandboxOutcomes: sandbox ? DEMO_LINE.sandboxOutcomes.map((o) => ({ ...o })) : [],
  };
}
