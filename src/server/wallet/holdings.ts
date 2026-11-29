import { type Address, erc20Abi, getAddress } from "viem";

import { QIE_CONTRACTS } from "@/config/chain";
import { QIE_TOKENS, type QieToken } from "@/config/tokens";
import { aggregatorAbi } from "@/lib/abi/qielend";
import { publicClient } from "@/server/chain/client";
import { currentRate } from "@/server/rates";
import { qiePerUsd } from "@/server/rates/qie";

/**
 * A wallet's holdings on QIE: every official token, its value in dollars and naira, and what it can do here (pays,
 * unwraps, or swaps first). One balance read per token (QIE has no Multicall3); a token or price that can't be read
 * shows as unknown, never as zero.
 */

export interface Holding {
  symbol: string;
  name: string;
  logo: string;
  decimals: number;
  use: QieToken["use"];
  address: string | null;
  /** Base units, as a string; null when it couldn't be read. */
  balance: string | null;
  /** Dollars for one whole token; null when its price couldn't be read. */
  price: number | null;
  usd: number | null;
  ngn: number | null;
}

export interface Holdings {
  address: Address;
  tokens: Holding[];
  totalUsd: number | null;
  totalNgn: number | null;
  ngnPerUsd: number | null;
}

async function feedUsd(feed: string): Promise<number | null> {
  try {
    const round = await publicClient().readContract({ address: getAddress(feed), abi: aggregatorAbi, functionName: "latestRoundData" });
    const answer = Number(round[1]) / 1e8;
    return answer > 0 ? answer : null;
  } catch {
    return null;
  }
}

export async function holdingsOf(owner: Address): Promise<Holdings> {
  const client = publicClient();
  const [balances, qie, bnb, eth, rate] = await Promise.all([
    Promise.all(
      QIE_TOKENS.map(async (t) => {
        try {
          return t.address
            ? await client.readContract({ address: t.address, abi: erc20Abi, functionName: "balanceOf", args: [owner] })
            : await client.getBalance({ address: owner });
        } catch {
          return null;
        }
      }),
    ),
    qiePerUsd().then((perUsd) => (perUsd > 0 ? 1 / perUsd : null)).catch(() => null),
    feedUsd(QIE_CONTRACTS.bnbUsdtFeed),
    feedUsd(QIE_CONTRACTS.ethUsdtFeed),
    currentRate("NGN").catch(() => null),
  ]);
  const unit = { qie, usd: 1, bnb, eth } as const;
  const ngnPerUsd = rate?.localPerUsd ?? null;
  const tokens = QIE_TOKENS.map((t, i): Holding => {
    const raw = balances[i];
    const price = unit[t.price];
    const amount = raw === null ? null : Number(raw) / 10 ** t.decimals;
    const usd = amount !== null && price !== null ? amount * price : null;
    return {
      symbol: t.symbol,
      name: t.name,
      logo: t.logo,
      decimals: t.decimals,
      use: t.use,
      address: t.address,
      balance: raw === null ? null : raw.toString(),
      price,
      usd,
      ngn: usd !== null && ngnPerUsd ? usd * ngnPerUsd : null,
    };
  });
  const known = tokens.filter((t) => t.usd !== null);
  const totalUsd = known.length ? known.reduce((sum, t) => sum + (t.usd ?? 0), 0) : null;
  return { address: owner, tokens, totalUsd, totalNgn: totalUsd !== null && ngnPerUsd ? totalUsd * ngnPerUsd : null, ngnPerUsd };
}
