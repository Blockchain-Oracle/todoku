import type { PayLinkView } from "@/server/pay-links";

/** A pay link's two lines (C16): who it's for (the verified name, or the number's last digits) and what it buys. */
export function payLinkLines(view: PayLinkView): { title: string; subtitle: string } {
  const { service, recipientLast4, holderMasked, planName } = view;
  const number = recipientLast4 ? `•••• ${recipientLast4}` : "";
  const title = holderMasked ?? (number || service.name);
  const what =
    service.kind === "airtime"
      ? `${service.name} airtime`
      : service.kind === "data"
        ? `${service.shortName} data${planName ? ` · ${planName}` : ""}`
        : [service.name, planName].filter(Boolean).join(" · ");
  return { title, subtitle: [what, holderMasked ? number : ""].filter(Boolean).join(" · ") };
}
