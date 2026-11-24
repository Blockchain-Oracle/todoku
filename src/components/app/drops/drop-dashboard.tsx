"use client";

/* eslint-disable @next/next/no-img-element -- local logos */
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, ArrowUpRight, Check, Copy, Share2 } from "lucide-react";
import Link from "next/link";
import { useMemo, useState, useSyncExternalStore } from "react";
import { renderSVG } from "uqr";
import { formatUnits } from "viem";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { FormError } from "@/components/ui/form-error";
import { useConnection } from "@/hooks/use-connection";
import { useCopy } from "@/hooks/use-copy";
import { useNow } from "@/hooks/use-now";
import { useWalletSession } from "@/hooks/use-wallet-session";
import { formatNaira } from "@/lib/format";
import { explorerUrl, qusdcSymbol } from "@/lib/network";
import { dropQuery } from "@/lib/query-keys";
import { cn } from "@/lib/utils";

import { useIdentity } from "../identity";
import { SignInCard } from "../sign-in-card";
import { DropTicket, NETWORK_LOGO } from "./drop-parts";
import { useFundDrop } from "./use-fund-drop";

/**
 * A drop's own page for its funder (C13): the link to share (with a QR for a room), what was claimed and spent,
 * every claim (masked number, status), and when it ends, what came back. An unfunded drop can be funded here.
 */

const subscribeNothing = () => () => {};
const time = new Intl.DateTimeFormat("en-NG", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Africa/Lagos" });

const CLAIM_STATUS: Record<string, { label: string; className: string }> = {
  quoted: { label: "Starting", className: "bg-muted" },
  held: { label: "Sending", className: "bg-muted" },
  delivering: { label: "Sending", className: "bg-muted" },
  delivered: { label: "Delivered", className: "bg-success text-success-foreground" },
  released: { label: "Delivered", className: "bg-success text-success-foreground" },
  failed: { label: "Failed", className: "bg-refund-surface text-refund" },
  refunded: { label: "Back in the pot", className: "bg-refund-surface text-refund" },
  expired: { label: "Didn’t start", className: "bg-muted text-muted-foreground" },
  needs_review: { label: "Checking", className: "bg-warning text-warning-foreground" },
};

export function DropDashboard({ id }: { id: string }) {
  const { address } = useConnection();
  const session = useWalletSession();
  const query = useQuery(dropQuery(id, session.signedIn));
  const now = useNow(30_000);
  const funder = useIdentity(query.data?.drop.funder);
  const funding = useFundDrop();
  const [asset, setAsset] = useState<"QIE" | "QUSDC">("QIE");
  const origin = useSyncExternalStore(subscribeNothing, () => window.location.origin, () => "");
  const link = origin ? `${origin}/d/${id}` : `/d/${id}`;
  const qr = useMemo(() => (origin ? renderSVG(link, { border: 1, ecc: "M" }) : null), [link, origin]);

  if (query.isPending) {
    return (
      <div className="space-y-4 pt-2">
        <Skeleton className="h-72 w-full rounded-[30px]" />
        <Skeleton className="h-40 w-full rounded-[26px]" />
      </div>
    );
  }
  if (!query.data) return <p className="py-16 text-center text-muted-foreground">Drop not found.</p>;

  const { drop, detail } = query.data;
  const funderName = funder.data?.qieName ?? `${drop.funder.slice(0, 6)}…${drop.funder.slice(-4)}`;
  const isFunder = address?.toLowerCase() === drop.funder;
  const left = Math.max(0, drop.claims - drop.claimed);

  return (
    <div className="space-y-5 pb-8 pt-1">
      <header className="flex items-center gap-2">
        <Link href="/app/drops" aria-label="Back" className="grid size-11 shrink-0 place-items-center rounded-full border border-border bg-card hover:bg-muted">
          <ArrowLeft className="size-5" />
        </Link>
        <h1 className="ml-1 truncate font-display text-[1.85rem] font-semibold leading-none tracking-[-0.045em]">Your drop</h1>
      </header>

      <DropTicket drop={drop} funder={funderName} now={now} heading="h2" />

      {isFunder && !session.loading && !session.signedIn ? (
        <SignInCard compact title="Sign in to see the claims" body="Who claimed stays private to you." />
      ) : null}

      {drop.status === "funding" && isFunder ? (
        <section className="space-y-3 rounded-[26px] border border-border bg-card p-4">
          <p className="font-semibold">Finish funding to open it</p>
          <div className="grid grid-cols-2 gap-2">
            {(["QIE", "QUSDC"] as const).map((a) => (
              <button
                key={a}
                type="button"
                onClick={() => setAsset(a)}
                className={cn("rounded-[16px] border p-2.5 text-sm font-semibold", asset === a ? "border-foreground ring-1 ring-foreground" : "border-border")}
              >
                Fund with {a === "QIE" ? "QIE" : qusdcSymbol}
              </button>
            ))}
          </div>
          {funding.error ? <FormError>{funding.error}</FormError> : null}
          <Button className="w-full" size="lg" loading={funding.busy} onClick={() => funding.fund({ dropId: drop.id, asset }).then(() => query.refetch())}>
            {`Fund ${formatNaira(drop.perClaimLocal * drop.claims)}`}
          </Button>
          <p role="status" className="min-h-4 text-center text-sm text-muted-foreground">
            {funding.label("")}
          </p>
        </section>
      ) : null}

      {drop.status === "live" ? <ShareCard link={link} qr={qr} title={drop.title} /> : null}

      {detail ? (
        <>
          <section className="grid grid-cols-3 gap-2.5">
            <Tile label="Claimed" value={`${drop.claimed}/${drop.claims}`} />
            <Tile label="Delivered" value={formatNaira(detail.spentLocal)} tone="success" />
            <Tile
              label={drop.status === "ended" ? "Came back" : "Still in the pot"}
              value={
                drop.status === "ended"
                  ? `${Number(formatUnits(BigInt(detail.returnedQusdc ?? "0"), 6)).toFixed(2)} ${qusdcSymbol}`
                  : formatNaira(left * drop.perClaimLocal)
              }
            />
          </section>
          {detail.returnTxHash ? (
            <a
              href={`${explorerUrl}/tx/${detail.returnTxHash}`}
              target="_blank"
              rel="noreferrer"
              className="flex items-center justify-between rounded-[20px] bg-sky px-4 py-3 text-sm font-semibold"
            >
              What nobody claimed came back to your wallet
              <ArrowUpRight className="size-4" />
            </a>
          ) : null}

          <section className="rounded-[26px] border border-border bg-card p-2">
            <h2 className="px-3 pb-1 pt-2 font-mono text-[11px] uppercase tracking-[0.08em] text-muted-foreground">Claims</h2>
            {detail.claimList.length === 0 ? (
              <p className="px-3 pb-4 pt-2 text-sm text-muted-foreground">No claims yet. Share the link.</p>
            ) : (
              <ul>
                {detail.claimList.map((c) => {
                  const s = CLAIM_STATUS[c.status] ?? CLAIM_STATUS.quoted;
                  return (
                    <li key={c.orderId}>
                      <Link href={`/app/orders/${c.orderId}`} className="flex items-center gap-3 rounded-2xl px-3 py-2.5 hover:bg-muted">
                        <img width={36} height={36} decoding="async" src={NETWORK_LOGO[c.network] ?? NETWORK_LOGO.mtn} alt="" className="size-9 rounded-full" />
                        <span className="min-w-0 flex-1">
                          <span className="amount block font-semibold">•••• {c.last4}</span>
                          <span className="block truncate font-mono text-[11px] text-muted-foreground">
                            {c.claimer} · {time.format(new Date(c.createdAt))}
                          </span>
                        </span>
                        <span className={cn("rounded-full px-2 py-0.5 text-xs font-semibold", s.className)}>{s.label}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </>
      ) : null}

      {drop.fundTxHash ? (
        <a
          href={`${explorerUrl}/tx/${drop.fundTxHash}`}
          target="_blank"
          rel="noreferrer"
          className="flex items-center justify-center gap-1 text-sm font-semibold text-muted-foreground hover:text-foreground"
        >
          Funding on QIE <ArrowUpRight className="size-3.5" />
        </a>
      ) : null}
    </div>
  );
}

function Tile({ label, value, tone }: { label: string; value: string; tone?: "success" }) {
  return (
    <div className="rounded-[20px] border border-border bg-card p-3">
      <p className="font-mono text-[10px] uppercase tracking-[0.08em] text-muted-foreground">{label}</p>
      <p className={cn("amount mt-1 truncate font-display text-lg font-semibold tracking-[-0.03em]", tone === "success" && "text-success-ink")}>{value}</p>
    </div>
  );
}

function ShareCard({ link, qr, title }: { link: string; qr: string | null; title: string }) {
  const { copy, copied } = useCopy();
  const canShare = useSyncExternalStore(subscribeNothing, () => "share" in navigator, () => false);
  const share = async () => {
    if (canShare) {
      try {
        await navigator.share({ title, text: `${title}: claim free airtime on Todoku`, url: link });
        return;
      } catch {
        // Closed the sheet: copy instead.
      }
    }
    await copy(link, "Drop link");
  };
  return (
    <section className="flex gap-4 rounded-[26px] bg-butter p-4">
      {qr ? (
        <div
          aria-label="QR code for the drop link"
          role="img"
          className="size-28 shrink-0 rounded-[14px] bg-white p-1.5 [&_svg]:size-full"
          dangerouslySetInnerHTML={{ __html: qr }}
        />
      ) : null}
      <div className="flex min-w-0 flex-1 flex-col justify-between gap-3">
        <div>
          <p className="font-semibold">Share this link</p>
          <p className="truncate font-mono text-xs text-foreground/70">{link.replace(/^https?:\/\//, "")}</p>
          <p className="mt-1 text-xs text-foreground/60">Or show the code in a room: people scan it with their phone.</p>
        </div>
        <Button size="sm" onClick={share} className="w-fit">
          {copied ? <Check className="size-4" /> : canShare ? <Share2 className="size-4" /> : <Copy className="size-4" />}
          {copied ? "Link copied" : canShare ? "Share" : "Copy link"}
        </Button>
      </div>
    </section>
  );
}
