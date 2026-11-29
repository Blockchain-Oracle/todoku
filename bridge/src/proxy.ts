import { type NextRequest, NextResponse } from "next/server";

/**
 * The card moved from / to /app (/ is the landing page now). Links made before the move, and Todoku's prefilled links
 * (?to=qie&usd=5) or a transfer to continue (?t=<id>), still land on the card.
 */
export function proxy(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  if (!["t", "to", "usd", "from", "amount"].some((key) => searchParams.has(key))) return NextResponse.next();
  const url = request.nextUrl.clone();
  url.pathname = "/app";
  return NextResponse.redirect(url);
}

export const config = { matcher: "/" };
