import { type Address, type Hex, hashTypedData } from "viem";
import { privateKeyToAccount } from "viem/accounts";

import { serverEnv } from "@/config/env";

import { activeChainId } from "./network";

/**
 * EIP-712 quotes the escrow accepts (TodokuEscrow `Quote` / `PotQuote`). The web app holds only this key: it can
 * authorise a payment of an exact amount by an exact payer before an expiry, and cannot move any money.
 */

export const quoteTypes = {
  Quote: [
    { name: "payer", type: "address" },
    { name: "orderIds", type: "bytes32[]" },
    { name: "amounts", type: "uint256[]" },
    { name: "expiry", type: "uint256" },
  ],
} as const;

export const potQuoteTypes = {
  PotQuote: [
    { name: "potId", type: "bytes32" },
    { name: "funder", type: "address" },
    { name: "amount", type: "uint256" },
    { name: "perClaim", type: "uint256" },
    { name: "endsAt", type: "uint256" },
    { name: "expiry", type: "uint256" },
  ],
} as const;

export function escrowDomain(escrow: Address) {
  return { name: "TodokuEscrow", version: "1", chainId: activeChainId(), verifyingContract: escrow } as const;
}

export interface QuoteMessage {
  payer: Address;
  orderIds: Hex[];
  amounts: bigint[];
  expiry: bigint;
}

function signer() {
  const key = serverEnv().QUOTE_SIGNER_KEY;
  if (!key) throw new Error("QUOTE_SIGNER_KEY is not configured");
  return privateKeyToAccount(key as Hex);
}

export function quoteSignerAddress(): Address {
  return signer().address;
}

export async function signQuote(escrow: Address, message: QuoteMessage): Promise<Hex> {
  return signer().signTypedData({ domain: escrowDomain(escrow), types: quoteTypes, primaryType: "Quote", message });
}

export function quoteDigest(escrow: Address, message: QuoteMessage): Hex {
  return hashTypedData({ domain: escrowDomain(escrow), types: quoteTypes, primaryType: "Quote", message });
}
