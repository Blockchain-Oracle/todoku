import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { PayLinkScreen } from "@/components/app/pay-link-screen";
import { formatNaira } from "@/lib/format";
import { payLinkLines } from "@/lib/pay-link-copy";
import { payLinkView } from "@/server/pay-links";

/** A pay-for-me link (C16): the bill someone asked for, paid by whoever opens it. */

const valid = (id: string) => /^[A-Za-z0-9_-]{8,32}$/.test(id);

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const view = valid(id) ? await payLinkView(id).catch(() => null) : null;
  if (!view) return { title: "Pay link" };
  const { subtitle } = payLinkLines(view);
  return {
    title: `Pay ${formatNaira(view.amountLocal)} · ${subtitle}`,
    description: view.note ?? "Pay with QIE on Todoku. If it doesn’t arrive, the money comes back.",
    robots: { index: false },
  };
}

export default async function PayLinkPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const view = valid(id) ? await payLinkView(id) : null;
  if (!view) notFound();
  return <PayLinkScreen initial={view} />;
}
