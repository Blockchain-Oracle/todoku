/* eslint-disable @next/next/no-img-element -- small local logos */
import { ArrowUpRight } from "lucide-react";
import Link from "next/link";

import { SERVICES, type ServiceKind } from "@/config/services";
import { cn } from "@/lib/utils";

/**
 * The five things Todoku sells, as tinted tiles (Fuse wallet's grid, Refero 49265036, in Payday Paper's tints):
 * each shows the real logos of who it pays, its name, and what's covered, so the grid itself says "MTN, IKEDC,
 * DStv" before anyone taps.
 */

const KINDS: { kind: ServiceKind; title: string; tint: string }[] = [
  { kind: "airtime", title: "Airtime", tint: "bg-butter" },
  { kind: "data", title: "Data", tint: "bg-sky" },
  { kind: "electricity", title: "Electricity", tint: "bg-sand" },
  { kind: "tv", title: "TV", tint: "bg-blush" },
  { kind: "exam", title: "Exam PINs", tint: "bg-mint" },
];

const TILE = "group flex h-full rounded-[26px] p-4 transition-transform duration-200";
const WIDE = "items-center gap-4";
const TALL = "min-h-[8.5rem] flex-col justify-between gap-5 sm:min-h-[9.5rem]";

const NG = (kind: ServiceKind) => SERVICES.filter((s) => s.kind === kind && s.country === "NG");

function coverage(kind: ServiceKind): string {
  const names = NG(kind).map((s) => s.shortName);
  if (kind === "electricity") return `${names.length} DisCos`;
  return [...new Set(names)].join(" · ");
}

function logos(kind: ServiceKind): string[] {
  return [...new Set(NG(kind).flatMap((s) => (s.logo ? [s.logo] : [])))].slice(0, 3);
}

/**
 * `sale`: an agent's New sale (C10): the same tiles, each opening its pay screen in sale mode. A shop's storefront
 * passes the kinds it sells (`only`), its attribution `query`, and `closed` while the shop isn't selling.
 */
export function ServiceGrid({
  sale = false,
  heading = true,
  title,
  only,
  query,
  closed = false,
}: {
  sale?: boolean;
  heading?: boolean;
  title?: string;
  only?: readonly string[];
  query?: string;
  closed?: boolean;
}) {
  const kinds = only ? KINDS.filter((k) => only.includes(k.kind)) : KINDS;
  return (
    <section aria-labelledby={heading ? "pay-for" : undefined} aria-label={heading ? undefined : "Services"} className="space-y-3">
      {heading ? (
        <h2 id="pay-for" className="px-1 font-mono text-[11px] uppercase tracking-[0.08em] text-muted-foreground">
          {title ?? (sale ? "Sell" : "Pay for")}
        </h2>
      ) : null}
      <ul className="grid grid-cols-2 gap-2.5 sm:gap-3">
        {kinds.map(({ kind, title: name, tint }, i) => {
          const last = kinds.length % 2 === 1 && i === kinds.length - 1;
          return (
            <li key={kind} className={last ? "col-span-2" : undefined}>
              {closed ? (
                <span aria-disabled className={cn(TILE, "opacity-55", last ? WIDE : TALL, tint)}>
                  <TileBody kind={kind} name={name} last={last} />
                </span>
              ) : (
                <Link
                  href={query ? `/app/pay/${kind}?${query}` : sale ? `/app/pay/${kind}?sale=1` : `/app/pay/${kind}`}
                  className={cn(TILE, "hover:-translate-y-0.5 active:scale-[0.99]", last ? WIDE : TALL, tint)}
                >
                  <TileBody kind={kind} name={name} last={last} />
                </Link>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** A tile's inside: who it pays (real logos), its name, and what's covered. */
function TileBody({ kind, name, last }: { kind: ServiceKind; name: string; last: boolean }) {
  return (
    <>
      <span className="flex -space-x-2">
        {logos(kind).map((logo) => (
          <img
            key={logo}
            src={`/logos/${logo}`}
            alt=""
            className={cn(
              "size-9 rounded-full bg-white ring-2 ring-white/80 dark:ring-black/20",
              kind === "electricity" || kind === "exam" ? "object-contain p-0.5" : "object-cover",
            )}
          />
        ))}
      </span>
      <span className={cn("min-w-0", last && "flex-1")}>
        <span className="flex items-center justify-between gap-2">
          <span className="font-display text-[1.3rem] font-semibold leading-tight tracking-[-0.03em]">{name}</span>
          <ArrowUpRight className="size-5 shrink-0 opacity-40 transition-opacity group-hover:opacity-100" />
        </span>
        <span className="mt-0.5 block truncate text-xs text-foreground/60">{coverage(kind)}</span>
      </span>
    </>
  );
}
