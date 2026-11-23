import { connection } from "next/server";
import { z } from "zod";

import { BENEFICIARIES } from "@/config/constants";
import { sessionAddress } from "@/server/auth/session";
import { beneficiaryFailure, isSaved, listBeneficiaries, saveFromOrder } from "@/server/beneficiaries";

/**
 * GET  /api/beneficiaries            the signed-in wallet's saved recipients (C7)
 * GET  /api/beneficiaries?order=<id> whether that order's recipient is saved
 * POST /api/beneficiaries            save the recipient of one of the wallet's orders: { orderId, label? }
 */

const orderParam = z.string().uuid();
const body = z.object({ orderId: z.string().uuid(), label: z.string().max(BENEFICIARIES.labelMax).optional() });

export async function GET(request: Request): Promise<Response> {
  await connection();
  const address = await sessionAddress();
  if (!address) return Response.json({ error: { code: "signed_out" } }, { status: 401 });
  const headers = { "cache-control": "private, no-store" };
  try {
    const order = new URL(request.url).searchParams.get("order");
    if (order) {
      const id = orderParam.safeParse(order);
      if (!id.success) return Response.json({ error: { code: "bad_request" } }, { status: 400 });
      return Response.json({ saved: await isSaved(id.data, address) }, { headers });
    }
    return Response.json({ beneficiaries: await listBeneficiaries(address) }, { headers });
  } catch (error) {
    return beneficiaryFailure(error);
  }
}

export async function POST(request: Request): Promise<Response> {
  await connection();
  const address = await sessionAddress();
  if (!address) return Response.json({ error: { code: "signed_out" } }, { status: 401 });
  const b = body.safeParse(await request.json().catch(() => null));
  if (!b.success) return Response.json({ error: { code: "bad_request", message: "Check the details" } }, { status: 400 });
  try {
    const saved = await saveFromOrder({ orderId: b.data.orderId, wallet: address, label: b.data.label });
    return Response.json({ beneficiary: saved }, { status: 201 });
  } catch (error) {
    return beneficiaryFailure(error);
  }
}
