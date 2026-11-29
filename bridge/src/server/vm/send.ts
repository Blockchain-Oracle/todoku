import "server-only";

import { readFileSync } from "node:fs";

import { sha256 } from "viem";
import { sign } from "viem/accounts";

import { serverEnv } from "@/config/env";
import { tronFromEvm, tronHex } from "@/engine/tron-address";
import { dripAccount } from "@/server/chain/signer";

/** The fee-cover key's Tron address (the same secp256k1 key as on EVM chains). */
export const tronDripAddress = () => tronFromEvm(dripAccount().address);

/**
 * The fee-cover wallet on Solana and Tron (revamp R4): a plain transfer of the chain's coin to someone who holds a
 * token there and too little of the coin to send it. Keys stay on the server (never printed). TON needs no cover:
 * Relay takes native TON only, which keeps its own fee.
 */

const SOLANA_RPC = "https://api.mainnet-beta.solana.com";
const TRONGRID = "https://api.trongrid.io";

// ---------- Solana ----------

async function solanaKeypair() {
  const { Keypair } = await import("@solana/web3.js");
  const env = serverEnv();
  const raw = env.DRIP_SOLANA_SECRET ?? (env.DRIP_SOLANA_KEYPAIR_FILE ? readFileSync(env.DRIP_SOLANA_KEYPAIR_FILE, "utf8") : null);
  if (!raw) throw new Error("The Solana fee-cover key is not set");
  return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(raw) as number[]));
}

export async function solanaDripAddress(): Promise<string> {
  return (await solanaKeypair()).publicKey.toBase58();
}

export async function sendSol(to: string, lamports: bigint): Promise<string> {
  const { Connection, PublicKey, sendAndConfirmTransaction, SystemProgram, Transaction } = await import("@solana/web3.js");
  const payer = await solanaKeypair();
  const connection = new Connection(SOLANA_RPC, "confirmed");
  const tx = new Transaction().add(SystemProgram.transfer({ fromPubkey: payer.publicKey, toPubkey: new PublicKey(to), lamports: Number(lamports) }));
  return sendAndConfirmTransaction(connection, tx, [payer]);
}

// ---------- Tron ----------

async function tronCall(path: string, body: unknown): Promise<Record<string, unknown>> {
  const response = await fetch(`${TRONGRID}${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(10_000) });
  if (!response.ok) throw new Error(`TronGrid ${response.status}`);
  return (await response.json()) as Record<string, unknown>;
}

/** Send TRX: the full node builds it, the fee-cover key signs its id (r ‖ s ‖ v+27, Tron's form), then broadcast. */
export async function sendTrx(to: string, sun: bigint): Promise<string> {
  const key = serverEnv().DRIP_KEY;
  if (!key) throw new Error("DRIP_KEY is not set");
  const tx = (await tronCall("/wallet/createtransaction", {
    owner_address: `41${dripAccount().address.slice(2).toLowerCase()}`,
    to_address: tronHex(to),
    amount: Number(sun),
    visible: false,
  })) as { txID?: string; raw_data_hex?: string; Error?: string };
  if (!tx.txID || !tx.raw_data_hex) throw new Error(`Tron didn't build the transfer: ${tx.Error ?? "unknown"}`);
  // The id is the hash of the raw data: check it before signing anything.
  if (sha256(`0x${tx.raw_data_hex}`).slice(2) !== tx.txID) throw new Error("Tron's transaction id doesn't match its data");
  const sig = await sign({ hash: `0x${tx.txID}`, privateKey: key as `0x${string}` });
  const v = (Number(sig.yParity ?? 0) + 27).toString(16).padStart(2, "0");
  const signature = `${sig.r.slice(2).padStart(64, "0")}${sig.s.slice(2).padStart(64, "0")}${v}`;
  const sent = await tronCall("/wallet/broadcasttransaction", { ...tx, signature: [signature] });
  if (!sent.result) throw new Error(`Tron refused the transfer: ${String(sent.message ?? sent.code ?? "unknown")}`);
  return tx.txID;
}
