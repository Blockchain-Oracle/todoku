import { connection } from "next/server";
import { z } from "zod";

import { sessionAddress } from "@/server/auth/session";
import { beneficiaryFailure, prefillFor } from "@/server/beneficiaries";

/**
 * GET /api/prefill?order=<id> | ?saved=<id>: what a pay screen starts with for "Buy again" or a saved recipient.
 * The full number goes only to the signed-in wallet that owns it.
 */

const query = z.union([z.object({ order: z.string().uuid() }), z.object({ saved: z.string().uuid() })]);

export async function GET(request: Request): Promise<Response> {
  await connection();
  const address = await sessionAddress();
  if (!address) return Response.json({ error: { code: "signed_out" } }, { status: 401 });
  const q = query.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!q.success) return Response.json({ error: { code: "bad_request" } }, { status: 400 });
  try {
    const prefill = await prefillFor(
      "order" in q.data ? { orderId: q.data.order } : { beneficiaryId: q.data.saved },
      address,
    );
    return Response.json(prefill, { headers: { "cache-control": "private, no-store" } });
  } catch (error) {
    return beneficiaryFailure(error);
  }
}
