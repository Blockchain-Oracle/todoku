import "server-only";

import { serverEnv } from "@/config/env";

/**
 * Test mode: while VTpass's live access is pending, a deployment runs on VTpass's sandbox as a normal integration
 * (Abu, 29 Nov). Payments and the escrow are real, on QIE mainnet; the provider's delivery is its test system's.
 * Going live is a key swap (`VTPASS_ENV=live` plus the live keys) and nothing else.
 *
 * Every order records it at quote time (`terms.testMode`), so a receipt keeps telling the truth after the switch.
 */
export function providerTestMode(provider: string): boolean {
  return provider === "vtpass" && serverEnv().VTPASS_ENV === "sandbox";
}

/** The deployment as a whole is in Test mode (the header chip, the number-field notes, the demo line). */
export function deploymentTestMode(): boolean {
  return providerTestMode("vtpass");
}
