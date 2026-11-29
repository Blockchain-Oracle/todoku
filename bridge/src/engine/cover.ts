import type { CoverStep } from "@/config/gas";
import { QIE_CHAIN_ID } from "@/config/qie";

import type { PlanLeg } from "./pairs";
import { isNative } from "./tokens";

/**
 * The token-spending steps this plan signs on one chain, as fee-cover steps. A cover is once a day per chain, so the
 * first one pays for all of them (QUSDC out: the redeem and the burn, both on QIE). Native inputs keep their own fee.
 */
export function coverSteps(legs: readonly PlanLeg[], chainId: number): CoverStep[] {
  const out: CoverStep[] = [];
  legs.forEach((leg, i) => {
    if (leg.kind === "relay") {
      if (i === 0 && leg.from.chainId === chainId && !isNative(leg.from)) out.push("source");
    } else if (leg.kind === "bridge") {
      if (leg.action.chainId === chainId && !isNative(leg.action.give)) out.push(chainId === QIE_CHAIN_ID ? "qie-bridge" : "lock");
    } else if (leg.kind === "send") {
      if (leg.token.chainId === chainId && !isNative(leg.token)) out.push("send");
    } else if (chainId === QIE_CHAIN_ID && !(leg.kind === "wrap" || (leg.kind === "dex" && isNative(leg.from)))) out.push(leg.kind);
  });
  return out;
}
