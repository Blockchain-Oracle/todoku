"use client";

import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Check, ChevronDown, Copy, Loader2, RotateCcw, Wallet } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { isAddress } from "viem";

import { Button } from "@/components/ui/button";
import { FormError } from "@/components/ui/form-error";
import { Input } from "@/components/ui/input";
import { QRCode } from "@/components/ui/qr-code";
import { useConnection } from "@/hooks/use-connection";
import { useNow } from "@/hooks/use-now";
import { formatToken } from "@/lib/format";
import { WalletError, injectedWallet, payFromInjected, qieNetwork } from "@/lib/injected-qie";
import { qieSymbol } from "@/lib/network";
import { cn } from "@/lib/utils";
import type { InboxView } from "@/server/inbox";

import { OpenInWallet } from "../open-in-wallet";

/**
 * Pay without the app (S4): the bill gets its own QIE address. Send the amount from any wallet or an exchange, or
 * scan the code in a phone wallet; the escrow takes it the moment it lands. Anything that can't pay the bill (too
 * little, too late) goes back to the refund address, and only there: the address can't send money anywhere else.
 */

/** The bill, as the quote API takes it (no payer: the address is the payer). */
export interface SendQieBill {
  serviceId?: string;
  recipient?: string;
  amountLocal?: number;
  planCode?: string;
  meterType?: "prepaid" | "postpaid";
  subscriptionType?: "renew" | "change";
  quantity?: number;
  contactPhone?: string;
  confirmRepeat?: boolean;
  payLink?: string;
}

async function openInbox(bill: SendQieBill, refundTo: string): Promise<InboxView> {
  const response = await fetch("/api/inbox", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ ...bill, refundTo }),
  });
  const data = (await response.json().catch(() => null)) as { inbox?: InboxView; error?: { message?: string } } | null;
  if (!response.ok || !data?.inbox) throw new Error(data?.error?.message ?? "Couldn’t make the address. Try again.");
  return data.inbox;
}

const DONE = new Set(["held", "delivering", "delivered", "released", "needs_review", "failed", "refunded", "reclaimed"]);

export function SendQie({ bill, onBack }: { bill: SendQieBill; onBack?: () => void }) {
  const { address } = useConnection();
  const [refundTo, setRefundTo] = useState(address ?? "");
  const [inbox, setInbox] = useState<InboxView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!inbox) {
    const valid = isAddress(refundTo);
    return (
      <div className="space-y-3">
        <label className="block space-y-1.5">
          <span className="text-sm font-semibold">Where should a refund go?</span>
          <Input
            value={refundTo}
            onChange={(e) => setRefundTo(e.target.value.trim())}
            placeholder="0x… your wallet on QIE"
            autoComplete="off"
            spellCheck={false}
            className="font-mono text-sm"
          />
          <span className="block text-xs text-muted-foreground">
            Your own wallet. Paying from an exchange? Use your wallet’s address, not the exchange’s.
          </span>
        </label>
        <Button
          size="lg"
          className="w-full"
          loading={busy}
          onClick={async () => {
            if (!valid) {
              setError("Enter a wallet address that starts with 0x.");
              return;
            }
            setBusy(true);
            setError(null);
            try {
              setInbox(await openInbox(bill, refundTo));
            } catch (e) {
              setError((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          Show the address <ArrowRight className="size-4" />
        </Button>
        {error ? <FormError>{error}</FormError> : null}
        {onBack ? (
          <button type="button" onClick={onBack} className="min-h-11 w-full text-sm font-semibold underline-offset-4 hover:underline">
            Pay in the app instead
          </button>
        ) : null}
      </div>
    );
  }
  return <InboxStatus initial={inbox} onRestart={() => setInbox(null)} />;
}

/** A bill's own address while it waits for QIE: on the review sheet, and on its scan page (`/send/<orderId>`). */
export function InboxStatus({ initial, onRestart }: { initial: InboxView; onRestart?: () => void }) {
  const live = useQuery({
    queryKey: ["inbox", initial.orderId],
    queryFn: async (): Promise<InboxView> => {
      const response = await fetch(`/api/inbox/${initial.orderId}`, { cache: "no-store" });
      if (!response.ok) throw new Error("inbox_unavailable");
      return ((await response.json()) as { inbox: InboxView }).inbox;
    },
    initialData: initial,
    refetchInterval: (q) => (q.state.data && ["refunded", "expired"].includes(q.state.data.status) ? false : 5_000),
  });
  const inbox = live.data ?? initial;
  const now = useNow(1_000);
  const send = BigInt(inbox.sendWei);
  const received = BigInt(inbox.receivedWei);
  const left = Math.max(0, Math.floor((new Date(inbox.expiresAt).getTime() - now) / 1000));
  const paid = inbox.status === "paid" || DONE.has(inbox.orderStatus);
  // A wallet in this browser (a phone wallet's own browser, or an extension): it can add QIE and pay from here.
  const [wallet, setWallet] = useState(false);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- the provider exists only in the browser
  useEffect(() => setWallet(injectedWallet() !== null), []);

  if (paid) {
    return (
      <div className="space-y-3 rounded-3xl bg-success/10 p-5 text-center">
        <span className="mx-auto grid size-11 place-items-center rounded-full bg-success text-success-foreground">
          <Check className="size-5" />
        </span>
        <p className="font-semibold">Received. The escrow holds it while the bill is delivered.</p>
        <Button asChild className="w-full">
          <Link href={`/app/orders/${inbox.orderId}`}>Follow the delivery</Link>
        </Button>
      </div>
    );
  }
  if (inbox.status === "refunded" || inbox.status === "expired") {
    return (
      <div className="space-y-3 rounded-3xl bg-wash p-5 text-center">
        <p className="font-semibold">{inbox.status === "refunded" ? "Sent back to your refund address" : "This address expired"}</p>
        <p className="text-sm text-muted-foreground">
          {inbox.status === "refunded" ? <span className="font-mono">{short(inbox.refundTo)}</span> : "Nothing arrived, so nothing moved."}
        </p>
        {onRestart ? (
          <Button variant="outline" className="w-full" onClick={onRestart}>
            <RotateCcw className="size-4" /> Get a new address
          </Button>
        ) : (
          <Button asChild variant="outline" className="w-full">
            <Link href="/app/pay">Start a new bill</Link>
          </Button>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col items-center gap-3 rounded-3xl border border-border bg-card p-4">
        <QRCode value={inbox.scanUrl} size={196} errorCorrection="M" aria-label="QR code that opens this bill’s payment page on a phone" />
        <p className="text-center text-xs text-muted-foreground">
          Scan with your phone’s camera or wallet app. It opens this bill in your wallet, adds the QIE network if it’s
          missing, and pays. Or copy below.
        </p>
      </div>

      {wallet ? <PayHere inbox={inbox} /> : null}

      <CopyRow label="Send exactly" value={`${formatToken(send, 18, 4)} ${qieSymbol}`} copy={formatToken(send, 18, 6).replaceAll(",", "")} />
      <CopyRow label="To this address" value={short(inbox.address)} copy={inbox.address} mono />
      <p className="rounded-2xl bg-butter/60 px-3 py-2 text-sm">
        <span className="font-semibold">QIE network only</span> (chain {inbox.chainId}). Sending more is fine: the rest comes back.
      </p>

      <div role="status" className="flex items-center gap-2 rounded-2xl border border-border px-3 py-3 text-sm">
        <Loader2 className="size-4 shrink-0 animate-spin" />
        <span className="flex-1">
          {inbox.status === "partial" && received > 0n
            ? `Received ${formatToken(received, 18, 4)} of ${formatToken(send, 18, 4)} ${qieSymbol}. Send ${formatToken(send > received ? send - received : 0n, 18, 4)} more.`
            : `Watching for your ${qieSymbol}…`}
        </span>
        <span className="amount shrink-0 font-mono text-xs text-muted-foreground">
          {Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")}
        </span>
      </div>

      {wallet ? null : <OpenInWallet to={inbox.scanUrl} />}
      <AddQieYourself />
      <p className="text-center text-xs text-muted-foreground">
        If it can’t pay the bill, it goes back to <span className="font-mono">{short(inbox.refundTo)}</span>. Nobody else can move it.
      </p>
    </div>
  );
}

/** One button: the wallet this page is open in adds QIE if it must, then sends what's still owed to the address. */
function PayHere({ inbox }: { inbox: InboxView }) {
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const send = BigInt(inbox.sendWei);
  const received = BigInt(inbox.receivedWei);
  const owed = send > received ? send - received : send;
  if (sent) {
    return (
      <p role="status" className="flex items-center gap-2 rounded-2xl bg-success/10 px-3 py-3 text-sm font-semibold text-success-ink">
        <Check className="size-4 shrink-0" /> Sent from your wallet. It shows here once QIE confirms it.
      </p>
    );
  }
  return (
    <div className="space-y-2">
      <Button
        size="lg"
        className="w-full"
        loading={busy}
        onClick={async () => {
          setBusy(true);
          setError(null);
          try {
            await payFromInjected(inbox.address, owed);
            setSent(true);
          } catch (e) {
            setError(e instanceof WalletError ? e.message : "Your wallet didn’t send it. Try again.");
          } finally {
            setBusy(false);
          }
        }}
      >
        <Wallet className="size-4" /> Pay {formatToken(owed, 18, 4)} {qieSymbol} from this wallet
      </Button>
      <p className="px-1 text-center text-xs text-muted-foreground">Adds the QIE network to your wallet first if it isn’t there.</p>
      {error ? <FormError>{error}</FormError> : null}
    </div>
  );
}

/** What a wallet's "Add network" form asks for, for wallets and exchanges that can't be asked from a page. */
function AddQieYourself() {
  const rows = [
    { label: "Network name", value: qieNetwork.chainName },
    { label: "RPC URL", value: qieNetwork.rpcUrls[0]! },
    { label: "Chain ID", value: String(Number.parseInt(qieNetwork.chainId, 16)) },
    { label: "Currency symbol", value: qieNetwork.nativeCurrency.symbol },
    { label: "Block explorer", value: qieNetwork.blockExplorerUrls[0]! },
  ];
  return (
    <details className="group rounded-2xl border border-border px-4 py-1">
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 text-sm font-semibold [&::-webkit-details-marker]:hidden">
        Add the QIE network to your wallet yourself
        <ChevronDown className="size-4 shrink-0 transition-transform group-open:rotate-180" />
      </summary>
      <p className="pb-2 text-xs text-muted-foreground">
        In your wallet’s network list, choose Add network (a custom network) and fill in these.
      </p>
      <div className="space-y-2 pb-3">
        {rows.map((row) => (
          <CopyRow key={row.label} label={row.label} value={row.value} copy={row.value} mono={row.label !== "Network name"} />
        ))}
      </div>
    </details>
  );
}

function CopyRow({ label, value, copy, mono = false }: { label: string; value: string; copy: string; mono?: boolean }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex items-center justify-between gap-3 rounded-2xl bg-wash px-4 py-3">
      <div className="min-w-0">
        <p className="text-xs text-muted-foreground">{label}</p>
        <p className={cn("truncate font-semibold", mono && "font-mono text-sm")}>{value}</p>
      </div>
      <Button
        size="sm"
        variant="outline"
        className="shrink-0 bg-background"
        onClick={async () => {
          await navigator.clipboard.writeText(copy).catch(() => undefined);
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        }}
      >
        {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />} {copied ? "Copied" : "Copy"}
      </Button>
    </div>
  );
}

function short(address: string): string {
  return `${address.slice(0, 6)}…${address.slice(-4)}`;
}
