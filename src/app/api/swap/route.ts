import { connection } from "next/server";
import { getAddress, isAddress } from "viem";
import { z } from "zod";

import { QIE_APIS, QIE_CONTRACTS } from "@/config/chain";
import { activeNetwork } from "@/server/chain/network";

/**
 * GET /api/swap?amount=<QUSDC>&from=<address>: builds a QUSDC → QIE swap with QIEDEX's Swap API (it never signs or
 * sends anything). Returns the approval transaction when one is needed and the swap transaction, both for the
 * user's wallet to sign. Mainnet only: QIEDEX does not exist on testnet. Proxied so the browser talks to us only.
 */

const MAX_SWAP_QUSDC = 1_000;
const SLIPPAGE_BPS = 100;
const DEADLINE_SECONDS = 600;

const query = z.object({
  amount: z.coerce.number().positive().max(MAX_SWAP_QUSDC),
  from: z.string().refine(isAddress),
});

interface QiedexTx {
  to: string;
  data: string;
  value: string;
  chainId: number;
}

export async function GET(request: Request) {
  await connection();
  if (activeNetwork() !== "mainnet") return Response.json({ error: "mainnet_only" }, { status: 404 });

  const params = query.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!params.success) return Response.json({ error: "bad_request" }, { status: 400 });
  const from = getAddress(params.data.from);

  const url = new URL("/swap", QIE_APIS.qiedex);
  url.search = new URLSearchParams({
    tokenIn: QIE_CONTRACTS.qusdc,
    tokenOut: "QIE",
    amountInDecimal: String(params.data.amount),
    slippageBps: String(SLIPPAGE_BPS),
    recipient: from,
    from,
    deadline: String(DEADLINE_SECONDS),
    simulate: "false",
  }).toString();

  const response = await fetch(url, { signal: AbortSignal.timeout(10_000), cache: "no-store" }).catch(() => null);
  if (!response?.ok) return Response.json({ error: "swap_unavailable" }, { status: 503 });
  const body = (await response.json()) as {
    amountOutDecimal?: string;
    minAmountOutDecimal?: string;
    priceImpactPct?: number;
    totalCostPct?: number;
    router?: string;
    tx?: QiedexTx;
    approval?: { needed?: boolean; tx?: QiedexTx };
    balance?: { sufficient?: boolean };
  };

  // Only ever hand the wallet a call to the QIEDEX router or the QUSDC contract.
  const router = QIE_CONTRACTS.qiedexRouter.toLowerCase();
  if (!body.tx || body.tx.to.toLowerCase() !== router) return Response.json({ error: "swap_unavailable" }, { status: 503 });
  if (body.approval?.needed && body.approval.tx?.to.toLowerCase() !== QIE_CONTRACTS.qusdc.toLowerCase()) {
    return Response.json({ error: "swap_unavailable" }, { status: 503 });
  }

  return Response.json({
    amountOut: body.amountOutDecimal,
    minAmountOut: body.minAmountOutDecimal,
    priceImpactPct: body.priceImpactPct,
    totalCostPct: body.totalCostPct,
    sufficient: body.balance?.sufficient ?? true,
    approval: body.approval?.needed ? body.approval.tx : null,
    tx: body.tx,
  });
}
