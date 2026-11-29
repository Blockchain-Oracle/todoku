import "server-only";

import { type Address, decodeEventLog, decodeFunctionData, erc20Abi, type Hash, parseAbi } from "viem";

import { QIE_CHAIN_ID, QIE_CONTRACTS } from "@/config/qie";
import { BSC_LANE, ETH_LANE, qieBridgeV1Abi } from "@/engine/lanes";
import { LANE_INFO } from "@/engine/route";
import type { LaneId } from "@/engine/routers/types";
import { publicClient } from "@/server/chain/clients";

/** On-chain facts the transfer record is built from (never the browser's word). */

const vaultAbi = parseAbi([
  "function burn(uint256 amount)",
  "function processed(bytes32) view returns (bool)",
  "event Released(address indexed to, uint256 amount, bytes32 indexed sourceTxHash)",
]);

export const LANE_CONTRACTS: Record<LaneId, { sourceBridge: Address; wqie: Address; qieBridge: Address }> = {
  bsc: { sourceBridge: BSC_LANE.bscBridge, wqie: BSC_LANE.bscWqie, qieBridge: BSC_LANE.qieBridge },
  eth: { sourceBridge: ETH_LANE.vault, wqie: ETH_LANE.ethWqie, qieBridge: ETH_LANE.vault },
};

/** A confirmed, successful transaction sent by the user (a plan's legs). */
export async function verifyUserTx(chainId: number, hash: Hash, user: Address): Promise<boolean> {
  const client = publicClient(chainId);
  const [tx, receipt] = await Promise.all([client.getTransaction({ hash }).catch(() => null), client.getTransactionReceipt({ hash }).catch(() => null)]);
  return Boolean(tx && receipt && receipt.status === "success" && tx.from.toLowerCase() === user.toLowerCase());
}

/** The source deposit exists and was sent by the user. */
/**
 * The person's own deposit: they sent it, or (gasless USDC) Relay's solver sent it and its receipt moves the person's
 * own tokens out of their wallet (a Transfer log from them). Either way the money that left was theirs.
 */
export async function verifySourceTx(chainId: number, hash: Hash, user: Address): Promise<boolean> {
  const client = publicClient(chainId);
  const tx = await client.getTransaction({ hash }).catch(() => null);
  if (!tx) return false;
  if (tx.from.toLowerCase() === user.toLowerCase()) return true;
  const receipt = await client.getTransactionReceipt({ hash }).catch(() => null);
  if (!receipt || receipt.status !== "success") return false;
  return receipt.logs.some((log) => {
    try {
      const ev = decodeEventLog({ abi: erc20Abi, data: log.data, topics: log.topics });
      return ev.eventName === "Transfer" && ev.args.from.toLowerCase() === user.toLowerCase();
    } catch {
      return false;
    }
  });
}

/** WQIE that a fill transaction delivered to the user (sum of its Transfer logs to them), and its block. */
export async function wqieDelivered(lane: LaneId, fillTx: Hash, user: Address): Promise<{ amount: bigint; block: bigint } | null> {
  const chainId = LANE_INFO[lane].chainId;
  const receipt = await publicClient(chainId).getTransactionReceipt({ hash: fillTx }).catch(() => null);
  if (!receipt || receipt.status !== "success") return null;
  const wqie = LANE_CONTRACTS[lane].wqie.toLowerCase();
  let amount = 0n;
  for (const log of receipt.logs) {
    if (log.address.toLowerCase() !== wqie) continue;
    try {
      const ev = decodeEventLog({ abi: erc20Abi, data: log.data, topics: log.topics });
      if (ev.eventName === "Transfer" && ev.args.to.toLowerCase() === user.toLowerCase()) amount += ev.args.value;
    } catch {
      // not a Transfer
    }
  }
  return { amount, block: receipt.blockNumber };
}

/** A confirmed burn by the user on the lane's source bridge, and the amount it burned. */
export async function verifyBurn(lane: LaneId, burnTx: Hash, user: Address): Promise<{ amount: bigint; block: bigint } | null> {
  const chainId = LANE_INFO[lane].chainId;
  const client = publicClient(chainId);
  const [tx, receipt] = await Promise.all([client.getTransaction({ hash: burnTx }).catch(() => null), client.getTransactionReceipt({ hash: burnTx }).catch(() => null)]);
  if (!tx || !receipt || receipt.status !== "success") return null;
  if (tx.from.toLowerCase() !== user.toLowerCase() || tx.to?.toLowerCase() !== LANE_CONTRACTS[lane].sourceBridge.toLowerCase()) return null;
  const { functionName, args } = decodeFunctionData({ abi: vaultAbi, data: tx.input });
  if (functionName !== "burn") return null;
  return { amount: args[0], block: receipt.blockNumber };
}

/**
 * The user's last step on QIE, confirmed: a wrap into WQIE (to WQIE's contract) or a send to the recipient (native,
 * or a WQIE transfer). The release already paid the user, so this only records what they did with it.
 */
export async function verifyFinish(finishTx: Hash, user: Address, recipient: string | null): Promise<boolean> {
  const client = publicClient(QIE_CHAIN_ID);
  const [tx, receipt] = await Promise.all([client.getTransaction({ hash: finishTx }).catch(() => null), client.getTransactionReceipt({ hash: finishTx }).catch(() => null)]);
  if (!tx || !receipt || receipt.status !== "success" || tx.from.toLowerCase() !== user.toLowerCase()) return false;
  const to = tx.to?.toLowerCase();
  return to === QIE_CONTRACTS.wqie.toLowerCase() || (recipient !== null && to === recipient.toLowerCase());
}

/** Approximate QIE block at a time (3.6 s blocks), for a bounded log search. */
async function qieBlockAround(at: Date): Promise<bigint> {
  const client = publicClient(QIE_CHAIN_ID);
  const head = await client.getBlockNumber();
  const behind = BigInt(Math.max(0, Math.ceil((Date.now() - at.getTime()) / 3_600)) + 60);
  return head > behind ? head - behind : 0n;
}

/** QIE's release of this burn on QIE, if it has happened: the tx and the native QIE paid. */
export async function findRelease(lane: LaneId, user: Address, burnTx: Hash, burnAmount: bigint, burnedAt: Date): Promise<{ tx: Hash; amount: bigint } | null> {
  const client = publicClient(QIE_CHAIN_ID);
  const fromBlock = await qieBlockAround(burnedAt);
  if (lane === "eth") {
    const logs = await client.getContractEvents({ address: ETH_LANE.vault, abi: vaultAbi, eventName: "Released", args: { to: user, sourceTxHash: burnTx }, fromBlock });
    const hit = logs[0];
    return hit ? { tx: hit.transactionHash, amount: hit.args.amount ?? 0n } : null;
  }
  const logs = await client.getContractEvents({ address: BSC_LANE.qieBridge, abi: qieBridgeV1Abi, eventName: "Released", args: { to: user }, fromBlock });
  // The BNB Chain lane pays amount − fee; its fee is 0 today, so the payout equals the burn (01 §3 row 1).
  const hit = logs.find((l) => (l.args.amount ?? 0n) <= burnAmount && (l.args.amount ?? 0n) * 1000n >= burnAmount * 990n);
  return hit ? { tx: hit.transactionHash, amount: hit.args.amount ?? 0n } : null;
}
