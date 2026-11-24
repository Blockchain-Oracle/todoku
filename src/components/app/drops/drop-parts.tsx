/* eslint-disable @next/next/no-img-element -- local logos */
import { BadgeCheck, Gift, Users } from "lucide-react";

import { formatNaira } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { DropPublic } from "@/server/drops";

/**
 * A drop as a gift card (C13): what each person gets, from whom, how many are left and until when. Ink, with the
 * orange live dot while it's open; the bar fills as claims are taken.
 */

export const NETWORK_LOGO: Record<string, string> = {
  mtn: "/logos/mtn.png",
  airtel: "/logos/airtel.png",
  glo: "/logos/glo.png",
  "9mobile": "/logos/9mobile.png",
};

export const NETWORK_NAME: Record<string, string> = { mtn: "MTN", airtel: "Airtel", glo: "Glo", "9mobile": "T2" };

export function dropWhat(drop: Pick<DropPublic, "kind" | "network" | "planName">): string {
  const network = drop.network ? NETWORK_NAME[drop.network] : "Any network";
  if (drop.kind === "data") return `${network} data${drop.planName ? ` · ${drop.planName}` : ""}`;
  return `${network} airtime`;
}

export function endsIn(iso: string, now: number): string {
  if (!now) return "";
  const ms = new Date(iso).getTime() - now;
  if (ms <= 0) return "Ended";
  const m = Math.floor(ms / 60_000);
  if (m < 60) return `Ends in ${m}\u00a0min`;
  const h = Math.floor(m / 60);
  if (h < 48) return `Ends in ${h}\u00a0h ${m % 60}\u00a0min`;
  return `Ends in ${Math.round(h / 24)}\u00a0days`;
}

export function DropTicket({
  drop,
  funder,
  now,
  className,
  heading: Heading = "h1",
}: {
  /** The claim page's main heading is the drop's title; the funder's dashboard has its own. */
  heading?: "h1" | "h2";
  drop: DropPublic;
  /** The funder's `.qie` name or short address. */
  funder: string;
  now: number;
  className?: string;
}) {
  const live = drop.status === "live";
  const left = Math.max(0, drop.claims - drop.claimed);
  const pct = drop.claims ? Math.min(100, (drop.claimed / drop.claims) * 100) : 0;
  const logos = drop.network ? [drop.network] : ["mtn", "airtel", "glo", "9mobile"];
  return (
    <section className={cn("relative overflow-hidden rounded-[30px] bg-ink p-5 text-ink-foreground ring-1 ring-white/5 sm:p-6", className)}>
      <div aria-hidden className="pointer-events-none absolute -right-16 -top-16 size-56 rounded-full bg-[radial-gradient(closest-side,rgb(255_90_31/0.35),transparent)]" />
      <div className="relative flex items-center justify-between gap-3">
        <p className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.08em] text-ink-foreground/65">
          {live ? (
            <span className="relative flex size-2">
              <span className="absolute inset-0 animate-ping rounded-full bg-live/70 motion-reduce:hidden" />
              <span className="relative size-2 rounded-full bg-live" />
            </span>
          ) : (
            <Gift className="size-3.5" />
          )}
          {live ? "Airtime drop" : drop.status === "funding" ? "Not funded yet" : "Drop ended"}
        </p>
        <span className="flex -space-x-1.5">
          {logos.map((n) => (
            <img width={28} height={28} decoding="async" key={n} src={NETWORK_LOGO[n]} alt="" className="size-7 rounded-full bg-white object-cover ring-2 ring-ink" />
          ))}
        </span>
      </div>

      <Heading className="relative mt-5 font-display text-[1.45rem] font-semibold leading-tight tracking-[-0.03em]">{drop.title}</Heading>
      <p className="relative mt-1 text-sm text-ink-foreground/65">from {funder}</p>
      {drop.message ? <p className="relative mt-3 text-[15px] leading-relaxed text-ink-foreground/85">“{drop.message}”</p> : null}

      <div className="relative mt-6 flex items-end justify-between gap-3">
        <div>
          <p className="font-mono text-[10.5px] uppercase tracking-[0.08em] text-ink-foreground/55">Each person gets</p>
          <p className="amount font-display text-[2.6rem] font-semibold leading-none tracking-[-0.05em]">{formatNaira(drop.perClaimLocal)}</p>
          <p className="mt-1 text-sm text-ink-foreground/70">{dropWhat(drop)}</p>
        </div>
        {drop.rule === "verified" ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-ink-foreground/10 px-2.5 py-1 text-xs font-semibold">
            <BadgeCheck className="size-3.5 text-[#5bc18a]" /> Verified QIE IDs
          </span>
        ) : null}
      </div>

      <div className="relative mt-5">
        <div className="h-2 overflow-hidden rounded-full bg-ink-foreground/10">
          {/* Slides in from the left (a transform, so the bar keeps its rounded end and nothing re-lays out). */}
          <div className="h-full rounded-full bg-live transition-transform duration-700" style={{ transform: `translateX(${pct - 100}%)` }} />
        </div>
        <div className="mt-2 flex items-center justify-between text-xs text-ink-foreground/65">
          <span className="inline-flex items-center gap-1">
            <Users className="size-3.5" /> {left} of {drop.claims} left
          </span>
          <span>{live ? endsIn(drop.endsAt, now) : drop.status === "ended" ? "Ended" : ""}</span>
        </div>
      </div>
    </section>
  );
}
