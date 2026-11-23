import { OperatorLogo } from "@/components/app/pay/operator-logo";
import { Marquee } from "@/components/ui/marquee";
import { SERVICES } from "@/config/services";

/**
 * Every biller Todoku pays, from the catalogue itself (networks once, not once per airtime and data), in a slow
 * marquee: the networks, the DisCos, the TV providers and the exam boards. A server module, so the page can read
 * BILLER_COUNT as a number (only the marquee itself runs in the browser).
 */
const BILLERS = (() => {
  const seen = new Set<string>();
  return SERVICES.filter((s) => s.country === "NG").filter((s) => {
    const key = s.logo ?? s.shortName;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
})();

export const BILLER_COUNT = BILLERS.length;

export function Billers() {
  return (
    <Marquee label={`The ${BILLER_COUNT} billers Todoku pays`} duration={55}>
      {BILLERS.map((s) => (
        <span key={s.id} className="mx-2 inline-flex items-center gap-2 rounded-full border border-border bg-card py-1.5 pl-1.5 pr-4">
          <OperatorLogo name={s.shortName} logo={s.logo} className="size-7" />
          <span className="whitespace-nowrap text-sm font-medium">{s.shortName}</span>
        </span>
      ))}
    </Marquee>
  );
}
