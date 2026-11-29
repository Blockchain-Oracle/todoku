import "server-only";

import { NON_EVM_TOKENS } from "@/engine/non-evm-tokens";
import { SOLANA_CHAIN_ID, TON_CHAIN_ID, TRON_CHAIN_ID, type Vm } from "@/engine/vm";

/**
 * What a Solana, Tron or TON wallet holds of the tokens the bridge takes there (raw units by token address), read
 * from public endpoints: Solana RPC, TronGrid, toncenter. Throws when the chain doesn't answer (unknown is not zero).
 */

/** Solana's own public RPC answers token-account reads (publicnode blocks them; checked 2026-11-29). */
const SOLANA_RPC = "https://api.mainnet-beta.solana.com";
const SPL_TOKEN_PROGRAM = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";

export async function solana(address: string): Promise<Record<string, string>> {
  const rpc = async (method: string, params: unknown[]) => {
    const response = await fetch(SOLANA_RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }), signal: AbortSignal.timeout(8_000), cache: "no-store" });
    const body = (await response.json()) as { result?: unknown; error?: { message: string } };
    if (!response.ok || body.error) throw new Error(body.error?.message ?? `Solana RPC ${response.status}`);
    return body.result;
  };
  const [lamports, accounts] = await Promise.all([
    rpc("getBalance", [address]) as Promise<{ value: number }>,
    rpc("getTokenAccountsByOwner", [address, { programId: SPL_TOKEN_PROGRAM }, { encoding: "jsonParsed" }]) as Promise<{
      value: { account: { data: { parsed: { info: { mint: string; tokenAmount: { amount: string } } } } } }[];
    }>,
  ]);
  const out: Record<string, string> = { [NON_EVM_TOKENS[0].address]: String(lamports.value) };
  for (const a of accounts.value) {
    const { mint, tokenAmount } = a.account.data.parsed.info;
    out[mint] = (BigInt(out[mint] ?? "0") + BigInt(tokenAmount.amount)).toString();
  }
  return out;
}

export async function tron(address: string): Promise<Record<string, string>> {
  const response = await fetch(`https://api.trongrid.io/v1/accounts/${address}`, { signal: AbortSignal.timeout(8_000), cache: "no-store" });
  if (!response.ok) throw new Error(`TronGrid ${response.status}`);
  const body = (await response.json()) as { data: { balance?: number; trc20?: Record<string, string>[] }[] };
  const account = body.data[0];
  const trx = NON_EVM_TOKENS.find((t) => t.chainId === TRON_CHAIN_ID && t.symbol === "TRX")!;
  // A never-used address has no account yet: it holds nothing (TronGrid answered, so this is known).
  const out: Record<string, string> = { [trx.address]: String(account?.balance ?? 0) };
  for (const row of account?.trc20 ?? []) for (const [contract, raw] of Object.entries(row)) out[contract] = raw;
  return out;
}

export async function ton(address: string): Promise<Record<string, string>> {
  const response = await fetch(`https://toncenter.com/api/v2/getAddressBalance?address=${encodeURIComponent(address)}`, { signal: AbortSignal.timeout(8_000), cache: "no-store" });
  const body = (await response.json()) as { ok: boolean; result?: string };
  if (!response.ok || !body.ok || body.result === undefined) throw new Error(`toncenter ${response.status}`);
  const native = NON_EVM_TOKENS.find((t) => t.chainId === TON_CHAIN_ID)!;
  return { [native.address]: body.result };
}

export const READ: Record<Exclude<Vm, "evm">, (address: string) => Promise<Record<string, string>>> = { svm: solana, tvm: tron, ton };
export const CHAIN: Record<Exclude<Vm, "evm">, number> = { svm: SOLANA_CHAIN_ID, tvm: TRON_CHAIN_ID, ton: TON_CHAIN_ID };


/** The tokens the bridge takes on this VM's chain, with what `address` holds of each. */
export async function vmBalances(vm: Exclude<Vm, "evm">, address: string): Promise<Record<string, string>> {
  const all = await READ[vm](address);
  const listed = NON_EVM_TOKENS.filter((t) => t.chainId === CHAIN[vm]);
  return Object.fromEntries(listed.map((t) => [t.address, all[t.address] ?? "0"]));
}
