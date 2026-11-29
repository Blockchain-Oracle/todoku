"use client";

import type { RouterStep } from "@/engine/routers/types";

import { tonConnect } from "@/features/wallets/ton";

/**
 * Relay's steps on Solana, Tron and TON (revamp R4; formats in context/bridge/r4-notes.md), sent from the person's own
 * wallet on that chain. Each returns once the wallet has sent it; the caller then takes Relay's record of the deposit
 * as the transfer's source transaction (one confirmation rule for every VM).
 */

const SOLANA_RPC = "https://api.mainnet-beta.solana.com";
const TRONGRID = "https://api.trongrid.io";
/** At most this much TRX burns for energy on one contract call (USDT approve/deposit use ~14 TRX at most). */
const TRON_FEE_LIMIT_SUN = 100_000_000;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const hexToBytes = (hex: string) => Uint8Array.from((hex.replace(/^0x/, "").match(/.{1,2}/g) ?? []).map((b) => parseInt(b, 16)));

/** The Solana wallet's provider, as Reown's Solana adapter gives it (`useAppKitProvider("solana")`). */
export interface SolanaWallet {
  signAndSendTransaction: (tx: unknown) => Promise<string | { signature: string }>;
}

/** Solana: build a v0 transaction from Relay's instructions and lookup tables, then the wallet signs and sends it. */
export async function sendSolana(step: RouterStep, owner: string, wallet: SolanaWallet): Promise<string> {
  if (!step.svm) throw new Error("Not a Solana step");
  const { Connection, PublicKey, TransactionInstruction, TransactionMessage, VersionedTransaction } = await import("@solana/web3.js");
  const connection = new Connection(SOLANA_RPC, "confirmed");
  const tables = (await Promise.all(step.svm.addressLookupTableAddresses.map((a) => connection.getAddressLookupTable(new PublicKey(a)).then((r) => r.value)))).filter(
    (t): t is NonNullable<typeof t> => t !== null,
  );
  const instructions = step.svm.instructions.map(
    (i) =>
      new TransactionInstruction({
        programId: new PublicKey(i.programId),
        keys: i.keys.map((k) => ({ pubkey: new PublicKey(k.pubkey), isSigner: k.isSigner, isWritable: k.isWritable })),
        data: hexToBytes(i.data) as unknown as Buffer,
      }),
  );
  const { blockhash } = await connection.getLatestBlockhash();
  const message = new TransactionMessage({ payerKey: new PublicKey(owner), recentBlockhash: blockhash, instructions }).compileToV0Message(tables);
  const result = await wallet.signAndSendTransaction(new VersionedTransaction(message));
  // Most wallets answer with the signature; some wrap it in an object (Hashi saw Coinbase do so).
  return typeof result === "string" ? result : result.signature;
}

/** The Tron wallet, as Reown's Tron adapter gives it: injected wallets sign through `request`, WalletConnect ones through `signTransaction`. */
export interface TronWallet {
  request?: (args: { method: string; params?: unknown }) => Promise<unknown>;
  signTransaction?: (transaction: unknown, address?: string) => Promise<unknown>;
}

async function tron(path: string, body: unknown): Promise<Record<string, unknown>> {
  const response = await fetch(`${TRONGRID}${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  if (!response.ok) throw new Error(`Tron didn't answer (${response.status})`);
  return (await response.json()) as Record<string, unknown>;
}

/** Tron: build the contract call on a full node, sign it in the wallet, broadcast it; an approve waits until mined. */
export async function sendTron(step: RouterStep, owner: string, wallet: TronWallet): Promise<string> {
  if (!step.tvm) throw new Error("Not a Tron step");
  const p = step.tvm.parameter;
  const built = await tron("/wallet/triggersmartcontract", {
    owner_address: p.owner_address,
    contract_address: p.contract_address,
    data: p.data,
    call_value: p.call_value ?? 0,
    fee_limit: TRON_FEE_LIMIT_SUN,
    visible: false,
  });
  const transaction = built.transaction as Record<string, unknown> | undefined;
  if (!transaction || !(built.result as { result?: boolean } | undefined)?.result) throw new Error("Tron couldn't build this call");
  const signed = wallet.request
    ? await wallet.request({ method: "tron_sendTransaction", params: { transaction } }).catch(async (error: unknown) => {
        if (wallet.signTransaction) return wallet.signTransaction(transaction, owner);
        throw error;
      })
    : await wallet.signTransaction!(transaction, owner);
  const sent = await tron("/wallet/broadcasttransaction", signed);
  if (!sent.result) throw new Error(`Tron refused it: ${String(sent.message ?? sent.code ?? "unknown")}`);
  const txid = String((signed as { txID?: string }).txID ?? transaction.txID);
  if (step.id.startsWith("approve")) {
    // The deposit spends this allowance: wait for the approve to be mined first.
    for (let i = 0; i < 40; i++) {
      const info = await tron("/wallet/gettransactioninfobyid", { value: txid });
      const result = (info.receipt as { result?: string } | undefined)?.result;
      if (result === "SUCCESS") break;
      if (result && result !== "SUCCESS") throw new Error(`The approve failed on Tron (${result})`);
      await sleep(3_000);
    }
  }
  return txid;
}

/** TON: send Relay's messages through TON Connect (the wallet shows them and signs). Returns the message's BOC. */
export async function sendTon(step: RouterStep): Promise<string> {
  if (!step.ton) throw new Error("Not a TON step");
  const ui = await tonConnect();
  const result = await ui.sendTransaction({
    validUntil: Math.floor(Date.now() / 1000) + 5 * 60,
    messages: step.ton.messages.map((m) => ({ address: m.to, amount: m.value, payload: m.body })),
  });
  return result.boc;
}
