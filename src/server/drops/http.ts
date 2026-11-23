import { GuardError } from "@/server/orders/guards";
import { QUOTE_ERROR_STATUS } from "@/server/orders/service";

import { DROP_ERROR_STATUS, DropError } from "./index";

const NO_STORE = { "cache-control": "no-store, private" };

/** A drop route's failure as JSON: the code and a sentence the page can show. */
export function dropFailure(error: unknown): Response {
  if (error instanceof DropError) {
    return Response.json({ error: { code: error.code, message: error.message } }, { status: DROP_ERROR_STATUS[error.code], headers: NO_STORE });
  }
  if (error instanceof GuardError) {
    return Response.json({ error: { code: error.code, message: error.message } }, { status: QUOTE_ERROR_STATUS[error.code] ?? 422, headers: NO_STORE });
  }
  console.error("[drops] unexpected error", error);
  return Response.json({ error: { code: "unexpected", message: "Something went wrong" } }, { status: 500, headers: NO_STORE });
}
