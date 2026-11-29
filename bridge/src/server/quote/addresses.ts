import "server-only";

import type { Token } from "@/engine/tokens";
import { PRICE_ONLY_ADDRESS, vmOf } from "@/engine/vm";

/** The sending address on a non-EVM source: the connected wallet, or a known-valid address for a price only. */
export function originOf(input: { from: Token; origin?: string }): string | undefined {
  const vm = vmOf(input.from.chainId);
  return vm === "evm" ? undefined : (input.origin ?? PRICE_ONLY_ADDRESS[vm]);
}
