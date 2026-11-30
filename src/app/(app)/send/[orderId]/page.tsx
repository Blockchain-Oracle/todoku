import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";

import { SendScreen } from "@/components/app/pay/send-screen";
import { inboxView } from "@/server/inbox";

/**
 * A bill's own QIE address, as its QR opens it on a phone. A wallet's scanner opens it in the wallet's own browser,
 * where one button adds QIE to the wallet (if missing) and pays; a phone camera opens it in the phone's browser, with
 * links that reopen it in MetaMask, Trust, Coinbase Wallet or OKX.
 */

export const metadata: Metadata = {
  title: "Pay this bill with QIE",
  description: "Send QIE to this bill's own address. If it can't pay the bill, it goes back to the refund address.",
  robots: { index: false },
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function SendPage({ params }: PageProps<"/send/[orderId]">) {
  await connection();
  const { orderId } = await params;
  const inbox = UUID.test(orderId) ? await inboxView(orderId) : null;
  if (!inbox) notFound();
  return <SendScreen initial={inbox} />;
}
