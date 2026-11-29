import { isAddress } from "viem";

/**
 * Solana, Tron and TON beside the EVM chains (revamp R4; context/bridge/r4-notes.md). Relay's chain ids and currency
 * ids (from Relay's /chains, 2026-11-29). Each VM has its own wallet; the EVM wallet still receives on BNB Chain and
 * signs QIE's release, so a transfer from these chains uses two wallets.
 */

export type Vm = "evm" | "svm" | "tvm" | "ton";

export const SOLANA_CHAIN_ID = 792703809;
export const TRON_CHAIN_ID = 728126428;
export const TON_CHAIN_ID = 224235520;

/** Each non-EVM chain's native coin, as Relay names it. */
export const NON_EVM_NATIVE: Record<number, string> = {
  [SOLANA_CHAIN_ID]: "11111111111111111111111111111111",
  [TRON_CHAIN_ID]: "T9yD14Nj9j7xAB4dbGeiX9h8unkKHxuWwb",
  [TON_CHAIN_ID]: "EQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAM9c",
};

const NATIVE_IDS = new Set(Object.values(NON_EVM_NATIVE).map((a) => a.toLowerCase()));

export function vmOf(chainId: number): Vm {
  if (chainId === SOLANA_CHAIN_ID) return "svm";
  if (chainId === TRON_CHAIN_ID) return "tvm";
  if (chainId === TON_CHAIN_ID) return "ton";
  return "evm";
}

export const isNonEvmNative = (address: string) => NATIVE_IDS.has(address.toLowerCase());

/** AppKit's namespace for each VM (TON connects through TON Connect, outside AppKit). */
export const NAMESPACE: Record<Exclude<Vm, "ton">, "eip155" | "solana" | "tron"> = { evm: "eip155", svm: "solana", tvm: "tron" };

export const VM_NAME: Record<Vm, string> = { evm: "EVM", svm: "Solana", tvm: "Tron", ton: "TON" };

const BASE58 = /^[1-9A-HJ-NP-Za-km-z]+$/;

/** Is this a well-formed address on that VM? (Checked again by the chain itself before anything moves.) */
export function isVmAddress(vm: Vm, address: string): boolean {
  const a = address.trim();
  switch (vm) {
    case "evm":
      return isAddress(a);
    case "svm":
      return a.length >= 32 && a.length <= 44 && BASE58.test(a);
    case "tvm":
      return a.length === 34 && a.startsWith("T") && BASE58.test(a);
    case "ton":
      // User-friendly form (EQ/UQ/kQ/0Q + 46 base64url chars) or raw form (workchain:hex).
      return /^[EUk0]Q[A-Za-z0-9_-]{46}$/.test(a) || /^-?\d:[0-9a-fA-F]{64}$/.test(a);
  }
}

/**
 * Valid addresses to price with before a wallet of that VM is connected (Todoku's own fee-cover wallets: Relay quoted
 * them on 2026-11-29). Never a recipient of anyone's money: a real transfer always quotes the person's own address.
 */
export const PRICE_ONLY_ADDRESS: Record<Exclude<Vm, "evm">, string> = {
  svm: "CSjdPHabWXKdgveRVxPtzSQEqkMBuVSQMVFj5vdra3f3",
  tvm: "TVsqexFAPpEQyd1QMcsaBTbyJjdC8GMQHD",
  ton: "UQA6Qz5R1tLzXgPpMAbDyGhqGALil3WnqInUqni0vn7S5w6j",
};
