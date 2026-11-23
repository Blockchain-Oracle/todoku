import { type Address, encodeFunctionData, getAddress } from "viem";

import { FEED } from "@/config/constants";
import { serverEnv } from "@/config/env";
import { fiatRateFeedAbi } from "@/lib/abi/fiat-rate-feed";
import { publicClient } from "@/server/chain/client";
import { sendOperatorTx } from "@/server/chain/operator";

import { currentRate } from "./index";

/**
 * The naira rate on QIE (C18, add-on 10): the rate every Todoku price uses, published to `FiatRateFeed` (the same
 * AggregatorV3 shape as QIE Oracle's feeds) so any app on QIE can read it. A new round goes out when the rate
 * moved more than `FEED.deviationBps`, or when the last round is `FEED.heartbeatSeconds` old.
 */

export type FeedResult =
  | { published: false; reason: "no_feed" | "fresh" | "already_sent" }
  | { published: true; round: "new"; answer: string; ngnPerUsd: number; txHash?: string; why: "first" | "moved" | "heartbeat" };

/** US dollars per 1 naira × 10^decimals (the feed's answer) for "₦ per $1". */
export function answerFor(ngnPerUsd: number): bigint {
  return BigInt(Math.round(10 ** FEED.decimals / ngnPerUsd));
}

async function latest(feed: Address): Promise<{ answer: bigint; updatedAt: number } | null> {
  try {
    const [, answer, , updatedAt] = await publicClient().readContract({
      address: feed,
      abi: fiatRateFeedAbi,
      functionName: "latestRoundData",
    });
    return { answer, updatedAt: Number(updatedAt) };
  } catch {
    // No round yet (the contract reverts with RoundNotFound).
    return null;
  }
}

export async function publishFeedIfDue(nowSeconds = Math.floor(Date.now() / 1000)): Promise<FeedResult> {
  const address = serverEnv().NGN_FEED_ADDRESS;
  if (!address) return { published: false, reason: "no_feed" };
  const feed = getAddress(address);

  const rate = await currentRate("NGN");
  const answer = answerFor(rate.localPerUsd);
  const last = await latest(feed);

  let why: "first" | "moved" | "heartbeat" | null = null;
  if (!last) why = "first";
  else if (nowSeconds - last.updatedAt >= FEED.heartbeatSeconds) why = "heartbeat";
  else {
    const diff = answer > last.answer ? answer - last.answer : last.answer - answer;
    if (diff * 10_000n >= last.answer * BigInt(FEED.deviationBps)) why = "moved";
  }
  if (!why) return { published: false, reason: "fresh" };

  const sent = await sendOperatorTx({
    purpose: "feed_update",
    // One round per rate snapshot: a retried job never publishes the same snapshot twice.
    refId: `NGN:${rate.snapshotId}`,
    to: feed,
    data: encodeFunctionData({ abi: fiatRateFeedAbi, functionName: "updateAnswer", args: [answer] }),
    lane: "feed",
  });
  if (sent.status === "skipped") return { published: false, reason: "already_sent" };
  return {
    published: true,
    round: "new",
    answer: answer.toString(),
    ngnPerUsd: rate.localPerUsd,
    txHash: sent.txHash,
    why,
  };
}
