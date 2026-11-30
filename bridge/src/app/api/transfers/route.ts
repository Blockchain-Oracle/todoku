import { connection } from "next/server";
import { getAddress, isAddress, isHash } from "viem";
import { z } from "zod";

import { isVmAddress, vmOf } from "@/engine/vm";

import { verifySourceTx } from "@/server/transfers/chain-reads";
import { relayStatus } from "@/server/transfers/relay-status";
import { getTransfer, insertTransfer, listForAddress, listRecent, publicTransfer } from "@/server/transfers/store";
import { clientIp, rateLimit } from "@/server/rate-limit";

const createBody = z.object({
  id: z.string().regex(/^t_[a-z0-9]{12,32}$/),
  user: z.string().refine(isAddress),
  from: z.object({ chainId: z.number().int(), token: z.string().max(64), symbol: z.string().max(24), decimals: z.number().int().min(0).max(36), amount: z.string().regex(/^\d{1,40}$/), usd: z.number().nullable() }),
  router: z.enum(["relay", "lifi", "debridge"]),
  lane: z.enum(["bsc", "eth"]),
  requestId: z.string().max(100).nullable(),
  quotedQie: z.string().regex(/^\d{1,40}$/),
  minQie: z.string().regex(/^\d{1,40}$/),
  /** A 0x hash on EVM chains; a Solana signature, Tron txid or TON hash on those (as Relay recorded the deposit). */
  sourceTx: z.string().min(16).max(128),
  /** "deposit": paid to a Relay deposit address from any wallet or exchange (A3): checked against Relay's record. */
  via: z.enum(["deposit"]).optional(),
  deliver: z.enum(["qie", "wqie"]).default("qie"),
  /** Where it lands, in the destination chain's own format: an EVM, Solana, Tron or TON address (checked below). */
  recipient: z.string().min(26).max(128).nullable().optional(),
  /** Every route that isn't "anything → native QIE": the target token and the legs, in order. */
  kind: z.enum(["lane", "plan"]).default("lane"),
  to: z.object({ chainId: z.number().int(), token: z.string().max(64), symbol: z.string().max(24), decimals: z.number().int().min(0).max(36) }).optional(),
  legs: z
    .array(z.object({ id: z.string().max(40), kind: z.enum(["relay", "bridge", "unwrap", "wrap", "dex", "qusdc-mint", "qusdc-redeem", "send"]), chainId: z.number().int(), label: z.string().max(120) }))
    .max(8)
    .optional(),
});

/**
 * POST /api/transfers → record a transfer once its first transaction exists. The server checks that transaction
 * on-chain (sent by this user) before saving; everything after is derived from the chain by the watcher.
 */
export async function POST(request: Request): Promise<Response> {
  await connection();
  if (!rateLimit(`transfers:${clientIp(request)}`, 20, 60_000).ok) return Response.json({ error: "Slow down a little" }, { status: 429 });
  const parsed = createBody.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Bad transfer" }, { status: 400 });
  const b = parsed.data;
  const user = getAddress(b.user);
  if (b.kind === "plan" && (!b.to || !b.legs?.length)) return Response.json({ error: "Bad transfer" }, { status: 400 });
  // Out of QIE to Solana, Tron or TON the recipient is that chain's address, not an EVM one: check it by the
  // destination's own format, and keep it exactly as written (those formats are case-sensitive).
  const destVm = b.kind === "plan" && b.to ? vmOf(b.to.chainId) : "evm";
  if (b.recipient && !isVmAddress(destVm, b.recipient)) return Response.json({ error: "That address isn't one for the chain it lands on" }, { status: 400 });
  const recipient = !b.recipient
    ? null
    : destVm === "evm"
      ? b.recipient.toLowerCase() !== user.toLowerCase()
        ? getAddress(b.recipient).toLowerCase()
        : null
      : b.recipient.trim();
  // A wallet may replace the deposit (speed up, resubmit), so the hash it reported never lands. Relay's record of the
  // request names the deposit that did: accept that one when it is the user's.
  let sourceTx: string = b.sourceTx;
  if (vmOf(b.from.chainId) !== "evm" || b.via === "deposit") {
    // Solana, Tron or TON, or a deposit address paid from an exchange (its sender isn't the person): Relay's own record
    // of this request must name exactly this deposit.
    const status = b.requestId ? await relayStatus(b.requestId).catch(() => null) : null;
    if (!status?.inTx || status.inTx.toLowerCase() !== sourceTx.toLowerCase()) return Response.json({ error: "Relay hasn't seen that deposit yet" }, { status: 422 });
  } else if (!isHash(sourceTx) || !(await verifySourceTx(b.from.chainId, sourceTx as `0x${string}`, user))) {
    const status = b.requestId ? await relayStatus(b.requestId).catch(() => null) : null;
    const seen = status?.inTx;
    if (!seen || !(await verifySourceTx(b.from.chainId, seen as `0x${string}`, user))) return Response.json({ error: "That transaction isn't yours or isn't on chain yet" }, { status: 422 });
    sourceTx = seen;
  }
  await insertTransfer({
    id: b.id,
    userAddress: user.toLowerCase(),
    fromChainId: b.from.chainId,
    fromToken: b.from.token,
    fromSymbol: b.from.symbol,
    fromDecimals: b.from.decimals,
    fromAmount: b.from.amount,
    fromUsd: b.from.usd === null ? null : String(b.from.usd),
    router: b.router,
    lane: b.lane,
    requestId: b.requestId,
    quotedQie: b.quotedQie,
    minQie: b.minQie,
    sourceTx,
    deliver: b.deliver,
    recipient,
    kind: b.kind,
    ...(b.kind === "plan" && b.to && b.legs
      ? {
          toChainId: b.to.chainId,
          toToken: b.to.token,
          toSymbol: b.to.symbol,
          toDecimals: b.to.decimals,
          // The first leg is the transaction just checked: sent, not landed (its arrival is reported or watched next).
          legs: b.legs.map((l, i) => ({ ...l, state: i === 0 ? ("sent" as const) : ("pending" as const), tx: i === 0 ? sourceTx : null })),
        }
      : {}),
  });
  const row = await getTransfer(b.id);
  return Response.json(row ? publicTransfer(row) : null, { status: 201 });
}

/** GET /api/transfers?address=0x… → that wallet's transfers; without an address, the latest for the explorer. */
export async function GET(request: Request): Promise<Response> {
  await connection();
  const address = new URL(request.url).searchParams.get("address");
  if (address && !isAddress(address)) return Response.json({ error: "Bad address" }, { status: 400 });
  const rows = address ? await listForAddress(address) : await listRecent();
  return Response.json({ transfers: rows.map(publicTransfer) });
}
