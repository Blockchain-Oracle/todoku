import "server-only";

import { and, eq } from "drizzle-orm";
import { formatEther } from "viem";

import { DRIP } from "@/config/drip";
import { chainById } from "@/engine/chains";
import { publicClient } from "@/server/chain/clients";
import { dripAccount, sendNative, transferGas } from "@/server/chain/signer";
import { db } from "@/server/db/client";
import { drips } from "@/server/db/schema";
import { sendSol, sendTrx } from "@/server/vm/send";
import { vmOf } from "@/engine/vm";

/** The worker's drip job: send the queued cover once (the ledger makes it idempotent) and warn when the wallet runs low. */
export async function runDrip(dripId: number): Promise<void> {
  const [row] = await db().select().from(drips).where(eq(drips.id, dripId)).limit(1);
  if (!row || row.status !== "queued") return;
  const vm = vmOf(row.chainId);
  if (vm === "svm" || vm === "tvm") {
    // Solana and Tron aren't in the EVM signer's ledger: claim the row first so a retry can never pay twice.
    const [claimed] = await db().update(drips).set({ status: "sending" }).where(and(eq(drips.id, dripId), eq(drips.status, "queued"))).returning({ id: drips.id });
    if (!claimed) return;
    try {
      const hash = vm === "svm" ? await sendSol(row.toAddress, BigInt(row.amountWei)) : await sendTrx(row.toAddress, BigInt(row.amountWei));
      await db().update(drips).set({ status: "sent", txHash: hash }).where(eq(drips.id, dripId));
    } catch (error) {
      // It may have gone out before the error (a confirmation timeout): "failed" still counts toward today's limit.
      await db().update(drips).set({ status: "failed" }).where(eq(drips.id, dripId));
      console.warn(`[drip] ${chainById(row.chainId).name}`, error instanceof Error ? error.message : error);
    }
    return;
  }
  const client = publicClient(row.chainId);
  const balance = await client.getBalance({ address: dripAccount().address });
  const amount = BigInt(row.amountWei);
  const gas = await transferGas(row.chainId, dripAccount().address, row.toAddress as `0x${string}`, amount);
  if (balance < amount + gas * (await client.getGasPrice())) {
    await db().update(drips).set({ status: "refused" }).where(eq(drips.id, dripId));
    console.warn(`[drip] fee-cover wallet is empty on ${chainById(row.chainId).name}`);
    return;
  }
  const hash = await sendNative({ chainId: row.chainId, to: row.toAddress as `0x${string}`, value: amount, purpose: "drip", ref: String(dripId) });
  await db().update(drips).set({ status: "sent", txHash: hash }).where(eq(drips.id, dripId));
  const left = balance - amount;
  if (left < amount * BigInt(DRIP.floorCovers)) console.warn(`[drip] floor: ${formatEther(left)} ${chainById(row.chainId).native.symbol} left on ${chainById(row.chainId).name}`);
}
