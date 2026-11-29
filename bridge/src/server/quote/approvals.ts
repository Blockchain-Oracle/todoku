import "server-only";

import { type Address, erc20Abi } from "viem";

import { QIE_CHAIN_ID, QIE_CONTRACTS } from "@/config/qie";
import { ETH_USDT, type PlanLeg, WUSDC_QIE } from "@/engine/pairs";
import type { RouterQuote } from "@/engine/routers/types";
import { isNative } from "@/engine/tokens";
import { publicClient } from "@/server/chain/clients";

/**
 * Exact signatures per route (revamp R3: "approve skipped or needed, USDT reset, vault approve"): an approve counts
 * only when the person's allowance is short, and USDT on Ethereum needs a reset to 0 first when one is already set.
 * Without a wallet every approve counts (the honest upper bound).
 */

async function approvesFor(token: string, spender: string, chainId: number, amount: bigint, user: Address | undefined): Promise<number> {
  if (isNative({ address: token })) return 0;
  if (!user) return 1;
  const allowance = await publicClient(chainId)
    .readContract({ address: token as Address, abi: erc20Abi, functionName: "allowance", args: [user, spender as Address] })
    .catch(() => null);
  if (allowance === null) return 1;
  if (allowance >= amount) return 0;
  return token.toLowerCase() === ETH_USDT.toLowerCase() && allowance > 0n ? 2 : 1;
}

/** Signatures for every leg, in the person's wallet, with what each leg is expected to spend. */
export async function signaturesFor(legs: PlanLeg[], spends: bigint[], relay: RouterQuote | null, user: Address | undefined): Promise<number> {
  const counts = await Promise.all(
    legs.map(async (leg, i) => {
      const amount = spends[i] ?? 0n;
      switch (leg.kind) {
        case "relay":
          // Relay's own quote lists the approve when the allowance is short; a leg priced later needs one for a token.
          return i === 0 && relay ? relay.steps.length : isNative(leg.from) ? 1 : 2;
        case "bridge":
          return 1 + (leg.action.approve ? await approvesFor(leg.action.give.address, leg.action.contract, leg.action.chainId, amount, user) : 0);
        case "dex":
          return 1 + (await approvesFor(leg.from.address, QIE_CONTRACTS.qiedexRouter, QIE_CHAIN_ID, amount, user));
        case "qusdc-mint":
          return 1 + (await approvesFor(WUSDC_QIE, QIE_CONTRACTS.qusdVault, QIE_CHAIN_ID, amount, user));
        default:
          return 1;
      }
    }),
  );
  return counts.reduce((a, b) => a + b, 0);
}
