"use client";

import { useMutation } from "@tanstack/react-query";
import { ImageIcon } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { FormError } from "@/components/ui/form-error";
import { Input } from "@/components/ui/input";
import { QRCode } from "@/components/ui/qr-code";
import { PAY_LINK } from "@/config/constants";
import { clientEnv } from "@/config/env";
import { formatNaira } from "@/lib/format";
import { payCardBlob, sharePayCard } from "@/lib/pay-card";

import { ShareLinkField, ShareTargets } from "../share-link";
import { billLines } from "./bill-lines";
import { OperatorLogo } from "./operator-logo";
import type { ReviewRequest } from "./review-sheet";

/**
 * Pay-for-me: the same bill the review sheet would show, turned into a link someone else pays. No wallet
 * needed. The server checks the bill with the provider before the link exists; then the link is shown as a QR code
 * with copy and the usual places to send it.
 */
/** The pay link as one picture (logo, amount, bill, QR, link) for a chat or a status; saved where sharing files isn't possible. */
function ShareCardButton({ url, amount, subtitle, note, logo }: { url: string; amount: string; subtitle: string; note: string | null; logo: string | null }) {
  const [state, setState] = useState<"idle" | "busy" | "saved" | "error">("idle");
  return (
    <Button
      size="lg"
      className="w-full"
      loading={state === "busy"}
      onClick={async () => {
        setState("busy");
        try {
          const blob = await payCardBlob({ url, amount, subtitle, note, logo });
          const how = await sharePayCard(blob, `Please pay ${amount} for ${subtitle} on Todoku: ${url}`);
          setState(how === "saved" ? "saved" : "idle");
        } catch {
          // Closing the phone's share sheet lands here too; nothing to report.
          setState("idle");
        }
      }}
    >
      <ImageIcon className="size-4" /> {state === "saved" ? "Saved the picture" : "Share as a picture"}
    </Button>
  );
}

export function AskBody({ request }: { request: ReviewRequest }) {
  const [note, setNote] = useState("");
  const { title, subtitle } = billLines(request);
  const create = useMutation({
    mutationFn: async (): Promise<{ id: string; amountLocal: number }> => {
      const { service, phone, plan, bill } = request;
      const response = await fetch("/api/pay-links", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          serviceId: service.id,
          recipient: bill ? bill.recipient : phone,
          amountLocal: request.amountLocal,
          planCode: bill?.planCode ?? plan?.code,
          meterType: bill?.meterType,
          subscriptionType: bill?.subscriptionType,
          quantity: bill?.quantity,
          contactPhone: bill?.contactPhone,
          note: note.trim() || undefined,
        }),
      });
      const json = (await response.json().catch(() => null)) as { id?: string; amountLocal?: number; error?: { message?: string } } | null;
      if (!response.ok || !json?.id) throw new Error(json?.error?.message ?? "Couldn’t make the link. Try again");
      return { id: json.id, amountLocal: json.amountLocal ?? request.amountLocal ?? 0 };
    },
  });

  if (create.data) {
    const url = `${clientEnv.NEXT_PUBLIC_APP_URL}/p/${create.data.id}`;
    const amount = formatNaira(create.data.amountLocal);
    return (
      <div className="space-y-3 pb-2">
        <section className="flex flex-col items-center gap-3 rounded-[26px] border border-border bg-card p-5 text-center">
          <div className="rounded-[20px] bg-white p-3">
            <QRCode value={url} size={176} variant="dots" errorCorrection="M" color="#161617" background="#ffffff" reveal="load" aria-label={`QR code to pay ${amount}`} />
          </div>
          <div>
            <p className="amount font-display text-3xl font-semibold tracking-[-0.04em]">{amount}</p>
            <p className="text-sm text-muted-foreground">{subtitle}</p>
          </div>
        </section>
        <ShareCardButton
          url={url}
          amount={amount}
          subtitle={subtitle}
          note={note.trim() || null}
          logo={request.service.logo ? `/logos/${request.service.logo}` : null}
        />
        <ShareLinkField url={url} label="Pay link" />
        <ShareTargets url={url} title={`Pay ${amount} on Todoku`} text={`Please pay ${amount} for ${subtitle} on Todoku.`} />
        <p className="text-center text-xs text-muted-foreground">Open for {PAY_LINK.ttlHours} hours</p>
      </div>
    );
  }

  return (
    <div className="space-y-3 pb-2">
      <section className="overflow-hidden rounded-[26px] border border-border bg-card">
        <div className="flex items-center gap-3 p-4">
          <OperatorLogo name={request.service.shortName} logo={request.service.logo} className="size-11" />
          <div className="min-w-0 flex-1">
            <p className="amount truncate font-semibold tracking-[-0.01em]">{title}</p>
            <p className="truncate text-sm text-muted-foreground">{subtitle}</p>
          </div>
        </div>
        {request.amountLocal || request.plan ? (
          <div className="border-t border-border bg-background/60 px-4 py-4">
            <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-muted-foreground">They pay</p>
            <p className="amount font-display text-[2.6rem] font-semibold leading-none tracking-[-0.05em]">
              {formatNaira(request.amountLocal ?? request.plan?.amount ?? 0)}
            </p>
          </div>
        ) : null}
      </section>

      <label className="block space-y-1.5 px-1">
        <span className="text-sm font-semibold">
          Note <span className="font-normal text-muted-foreground">(optional)</span>
        </span>
        <Input
          value={note}
          onChange={(event) => setNote(event.target.value.slice(0, PAY_LINK.noteMax))}
          placeholder="Light for this month"
          autoComplete="off"
          enterKeyHint="done"
          disabled={create.isPending}
        />
      </label>

      {create.error ? <FormError className="px-1">{create.error.message}</FormError> : null}

      <Button size="lg" className="w-full" loading={create.isPending} onClick={() => create.mutate()}>
        Create pay link
      </Button>
    </div>
  );
}
