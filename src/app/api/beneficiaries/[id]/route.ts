import { connection } from "next/server";
import { z } from "zod";

import { sessionAddress } from "@/server/auth/session";
import { beneficiaryFailure, removeBeneficiary } from "@/server/beneficiaries";

/** DELETE /api/beneficiaries/[id]: remove one of the signed-in wallet's saved recipients. */
export async function DELETE(_request: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  await connection();
  const id = z.string().uuid().safeParse((await ctx.params).id);
  if (!id.success) return Response.json({ error: { code: "not_found" } }, { status: 404 });
  const address = await sessionAddress();
  if (!address) return Response.json({ error: { code: "signed_out" } }, { status: 401 });
  try {
    await removeBeneficiary(id.data, address);
    return new Response(null, { status: 204 });
  } catch (error) {
    return beneficiaryFailure(error);
  }
}
