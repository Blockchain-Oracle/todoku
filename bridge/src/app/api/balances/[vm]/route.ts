import { connection } from "next/server";

import { isVmAddress, type Vm } from "@/engine/vm";
import { clientIp, rateLimit } from "@/server/rate-limit";
import { vmBalances } from "@/server/vm/balances";

/**
 * GET /api/balances/{svm|tvm|ton}?address=… → what that wallet holds of the tokens the bridge takes from Solana, Tron
 * or TON, as { balances: { [token address]: raw } }. A chain that doesn't answer gives 502 (never zeros: unknown is
 * not empty).
 */
export async function GET(request: Request, { params }: { params: Promise<{ vm: string }> }): Promise<Response> {
  await connection();
  const { vm } = await params;
  const address = new URL(request.url).searchParams.get("address")?.trim() ?? "";
  if (!["svm", "tvm", "ton"].includes(vm) || !isVmAddress(vm as Vm, address)) return Response.json({ error: "Bad address" }, { status: 400 });
  if (!rateLimit(`balances:${clientIp(request)}`, 60, 60_000).ok) return Response.json({ error: "Slow down a little" }, { status: 429 });
  try {
    return Response.json({ balances: await vmBalances(vm as Exclude<Vm, "evm">, address) });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "Didn't answer" }, { status: 502 });
  }
}
