"use client";

import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Printer } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { renderSVG } from "uqr";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { AGENT } from "@/config/constants";
import { clientEnv } from "@/config/env";
import { useConnection } from "@/hooks/use-connection";
import { useWalletSession } from "@/hooks/use-wallet-session";
import { groupDigits } from "@/lib/bills";
import { formatNaira } from "@/lib/format";
import { orderDetail, orderTitle, statusLabel } from "@/lib/order-copy";
import { formatNgPhone } from "@/lib/phone";
import { SignedOutError, shopReceiptsQuery } from "@/lib/query-keys";
import { cn } from "@/lib/utils";
import { radioKeys } from "@/lib/radio-keys";
import type { ShopReceipt, ShopReceipts } from "@/server/agents";

import { SignInCard } from "../sign-in-card";
import { ConnectPrompt } from "./agent-parts";

/**
 * Shop receipts for a thermal printer (C6, C10): 58 mm or 80 mm paper, black on white, one receipt per page so a
 * cutter cuts between them. The token or PINs print for the walk-in customer (D13: they appear only to the paying
 * agent and on this paper). A QR code opens the public receipt, so the customer can check it was delivered.
 */

type Width = (typeof AGENT.printWidthsMm)[number];

/** Printable width on each paper: thermal heads leave about 5 mm each side. */
const PRINTABLE: Record<Width, string> = { 58: "48mm", 80: "72mm" };

const when = new Intl.DateTimeFormat("en-NG", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
  timeZone: "Africa/Lagos",
});

export function PrintScreen() {
  const router = useRouter();
  const params = useSearchParams();
  const ids = (params.get("ids") ?? "").split(",").filter(Boolean).slice(0, 20);
  const { address, status } = useConnection();
  const session = useWalletSession();
  const data = useQuery(shopReceiptsQuery(ids, address, session.signedIn));
  const asked = Number(params.get("w"));
  const [width, setWidth] = useState<Width | null>((AGENT.printWidthsMm as readonly number[]).includes(asked) ? (asked as Width) : null);
  const paper: Width = width ?? ((data.data?.shop?.printWidth as Width | undefined) ?? 58);

  return (
    <div className="space-y-4">
      {/* Paper width and margins for the print dialog; everything outside the receipts is hidden when printing. */}
      <style>{`@media print { @page { margin: 0; } html, body { background: #fff !important; } }`}</style>

      <div className="flex flex-wrap items-center gap-2 pt-1 print:hidden">
        <button
          type="button"
          onClick={() => router.back()}
          aria-label="Back"
          className="grid size-11 shrink-0 place-items-center rounded-full border border-border bg-card transition-colors hover:bg-muted print:hidden"
        >
          <ArrowLeft className="size-5" />
        </button>
        <h1 className="font-display text-[2.1rem] font-semibold leading-none tracking-[-0.045em]">Print</h1>
        <div role="radiogroup" onKeyDown={radioKeys} aria-label="Paper width" className="ml-auto flex rounded-full bg-muted p-0.5 text-sm font-semibold">
          {AGENT.printWidthsMm.map((w) => (
            <button
              key={w}
              type="button"
              role="radio"
              aria-checked={paper === w}
              tabIndex={paper === w ? 0 : -1}
              onClick={() => setWidth(w)}
              className={cn("rounded-full px-3 py-1 transition-colors", paper === w ? "bg-background shadow-sm" : "text-muted-foreground")}
            >
              {`${w}\u00a0mm`}
            </button>
          ))}
        </div>
        <Button onClick={() => window.print()} disabled={!data.data?.receipts.length}>
          <Printer className="size-4" /> Print {data.data?.receipts.length && data.data.receipts.length > 1 ? data.data.receipts.length : ""}
        </Button>
      </div>
      <p className="text-sm text-muted-foreground print:hidden">
        In the print dialog, pick your receipt printer and set margins to none. Each receipt prints on its own.
      </p>

      {status !== "connected" ? (
        <ConnectPrompt title="Connect to print" body="Receipts can show tokens and PINs, so they print only for the shop’s wallet." />
      ) : !session.loading && (!session.signedIn || data.error instanceof SignedOutError) ? (
        <SignInCard title="Sign in to print" body="Receipts can show tokens and PINs, so they print only for the shop’s wallet." />
      ) : data.isPending ? (
        <Skeleton className="mx-auto h-96 w-[58mm] rounded-none" />
      ) : !data.data?.receipts.length ? (
        <p className="rounded-[28px] border border-border bg-card p-5 text-sm print:hidden">Nothing to print here.</p>
      ) : (
        <div className="flex flex-col items-center gap-6 print:block">
          {data.data.receipts.map((receipt, i) => (
            <ThermalReceipt
              key={receipt.view.id}
              receipt={receipt}
              shop={data.data.shop}
              paper={paper}
              last={i === data.data.receipts.length - 1}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function Rule() {
  return <div className="my-2 border-t border-dashed border-black" aria-hidden />;
}

function Line({ label, value, strong = false }: { label: string; value: React.ReactNode; strong?: boolean }) {
  return (
    <div className="flex justify-between gap-2">
      <span>{label}</span>
      <span className={cn("text-right", strong && "font-bold")}>{value}</span>
    </div>
  );
}

function recipientText(receipt: ShopReceipt): string | null {
  const r = receipt.recipient;
  if (!r) return receipt.view.recipientLast4 ? `•••• ${receipt.view.recipientLast4}` : null;
  return receipt.view.service.kind === "airtime" || receipt.view.service.kind === "data" ? formatNgPhone(r) : groupDigits(r);
}

const RECIPIENT_WORD: Record<string, string> = {
  airtime: "Phone",
  data: "Phone",
  electricity: "Meter",
  tv: "Smartcard",
  exam: "Profile",
};

function ThermalReceipt({
  receipt,
  shop,
  paper,
  last,
}: {
  receipt: ShopReceipt;
  shop: ShopReceipts["shop"];
  paper: Width;
  last: boolean;
}) {
  const { view, vault, customerLabel } = receipt;
  const url = `${clientEnv.NEXT_PUBLIC_APP_URL.replace(/\/$/, "")}/r/${view.receiptSlug}`;
  const qr = renderSVG(url, { border: 1, ecc: "M" });
  const at = view.deliveredAt ?? view.paidAt;
  const recipient = recipientText(receipt);
  const status = statusLabel(view.status).label;
  const electricity = view.service.kind === "electricity";

  return (
    <article
      style={{ width: PRINTABLE[paper], fontSize: paper === 58 ? "11px" : "13px" }}
      className={cn(
        "bg-white p-[2mm] font-mono leading-snug text-black shadow-md ring-1 ring-black/10 print:p-0 print:shadow-none print:ring-0",
        !last && "print:break-after-page",
      )}
    >
      {shop ? (
        <header className="text-center">
          <p className="text-[1.25em] font-bold uppercase leading-tight">{shop.shopName}</p>
          <p>{shop.area}</p>
          <p>{formatNgPhone(shop.phone)}</p>
        </header>
      ) : (
        <p className="text-center text-[1.25em] font-bold">Todoku</p>
      )}
      <Rule />
      <Line label="Date" value={at ? when.format(new Date(at)) : "—"} />
      <Line label="Receipt" value={`${view.chainOrderId.slice(2, 8)}…${view.chainOrderId.slice(-4)}`} />
      {customerLabel ? <Line label="Customer" value={customerLabel} /> : null}
      <Rule />
      <p className="font-bold">{[orderTitle(view), orderDetail(view)].filter(Boolean).join(" · ")}</p>
      {recipient ? <Line label={RECIPIENT_WORD[view.service.kind] ?? "To"} value={recipient} /> : null}
      {view.holderMasked ? <Line label="Name" value={view.holderMasked} /> : null}
      <Line label="Amount" value={formatNaira(view.amountLocal)} strong />
      <Line label="Status" value={status.toUpperCase()} strong />

      {vault && (vault.token || vault.pins.length || vault.kcts.length) ? (
        <>
          <Rule />
          {vault.kcts.length ? (
            <div className="mb-1">
              <p>Enter these first, in order:</p>
              {vault.kcts.map((kct, i) => (
                <p key={kct} className="font-bold">
                  {i + 1}. {groupDigits(kct)}
                </p>
              ))}
            </div>
          ) : null}
          {vault.token ? (
            <div className="text-center">
              <p>{electricity ? "TOKEN" : "PIN"}</p>
              <p className="text-[1.3em] font-bold tracking-wide">{groupDigits(vault.token)}</p>
              {electricity && view.details?.units ? <p>{view.details.units}</p> : null}
            </div>
          ) : null}
          {vault.pins.map((p, i) => (
            <div key={`${p.serial}-${p.pin}`} className="mt-1">
              <p>
                PIN {i + 1}
                {p.serial ? ` · Serial ${p.serial}` : ""}
              </p>
              <p className="text-[1.2em] font-bold">{groupDigits(p.pin)}</p>
            </div>
          ))}
        </>
      ) : null}

      <Rule />
      <div className="flex items-center gap-2">
        <span
          className="block shrink-0"
          style={{ width: paper === 58 ? "18mm" : "22mm" }}
          // The QR is drawn as SVG from our own receipt URL.
          dangerouslySetInnerHTML={{ __html: qr }}
        />
        <p className="min-w-0 text-[0.85em]">
          Check it was delivered:
          <span className="block break-all">{url.replace(/^https?:\/\//, "")}</span>
        </p>
      </div>
      <Rule />
      <p className="text-center text-[0.85em]">
        Paid with QIE through Todoku.
        <br />
        If it doesn’t arrive, the shop gets the money back and refunds you.
      </p>
    </article>
  );
}
