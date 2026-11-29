import type { Hex } from "viem";

/**
 * Can this wallet use QIE's bridge? The bridge pays the caller's own address on the other chain (context/bridge/01 §4),
 * so the address must be one the person controls on both sides:
 * - code on BNB Chain or Ethereum that is not an EIP-7702 delegation (a Safe or a smart account) would burn from an
 *   address that has no owner on QIE, where no CREATE2 deployer exists to put the same contract;
 * - any code on QIE can't receive the BNB Chain lane's payout (`transfer`, 2,300 gas) and isn't the person's wallet;
 * - an EIP-7702 delegated EOA (code 0xef0100 + 20-byte address) is still the person's own key: allowed.
 */

export type WalletVerdict = { ok: true } | { ok: false; condition: "contract-wallet"; chainId: number };

/** EIP-7702 delegation designator: 0xef0100 followed by the delegate's 20-byte address (23 bytes in all). */
export function isDelegationDesignator(code: Hex | undefined): boolean {
  return typeof code === "string" && /^0xef0100[0-9a-fA-F]{40}$/.test(code);
}

function hasCode(code: Hex | undefined): boolean {
  return typeof code === "string" && code !== "0x" && code.length > 2;
}

/** `codes` maps chain id → `eth_getCode` at the wallet's address (undefined when the read failed). */
export function checkWallet(codes: Record<number, Hex | undefined>, qieChainId: number): WalletVerdict {
  for (const [id, code] of Object.entries(codes)) {
    const chainId = Number(id);
    if (!hasCode(code)) continue;
    if (chainId !== qieChainId && isDelegationDesignator(code)) continue;
    return { ok: false, condition: "contract-wallet", chainId };
  }
  return { ok: true };
}
