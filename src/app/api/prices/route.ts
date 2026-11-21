import { connection } from "next/server";

import { quoteQieForExactQusdc } from "@/server/chain/qiedex";
import { currentRate } from "@/server/rates";

/**
 * GET /api/prices: what the home screen needs to show balances in naira. The naira rate is the same reference
 * rate quotes use (before margin); the QIE price is QIEDEX's price for exactly 1 QUSDC. Cached for 30 seconds.
 */

const CACHE_MS = 30_000;
let cached: { at: number; body: unknown } | null = null;

export async function GET() {
  await connection();
  if (cached && Date.now() - cached.at < CACHE_MS) return Response.json(cached.body);
  try {
    const [rate, qie] = await Promise.all([currentRate("NGN"), quoteQieForExactQusdc(1_000_000n)]);
    const qiePerUsd = Number(qie.amountInWei) / 1e18;
    const body = {
      ngnPerUsd: rate.localPerUsd,
      qieUsd: qiePerUsd > 0 ? 1 / qiePerUsd : 0,
      source: { ngn: rate.source, qie: "qiedex" },
      at: new Date().toISOString(),
    };
    cached = { at: Date.now(), body };
    return Response.json(body);
  } catch {
    if (cached) return Response.json(cached.body);
    return Response.json({ error: "prices_unavailable" }, { status: 503 });
  }
}
