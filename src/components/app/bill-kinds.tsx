/* eslint-disable @next/next/no-img-element -- small local logos */
import { ArrowUpRight } from "lucide-react";
import Link from "next/link";

import { SERVICES, type ServiceKind } from "@/config/services";
import { cn } from "@/lib/utils";

/**
 * The five bills as tiles on the Pay page: who each pays, in real logos at a size you can recognise, its name, what it
 * covers, and what happens before you pay. Electricity gets the full row because it has twelve companies to show.
 */

const KINDS: {
  kind: ServiceKind;
  title: string;
  note: string;
  wide?: boolean;
}[] = [
  {
    kind: "airtime",
    title: "Airtime",
    note: "Any amount, any network. Lands in seconds.",
  },
  {
    kind: "data",
    title: "Data",
    note: "Daily to monthly plans, priced by the network.",
  },
  {
    kind: "electricity",
    title: "Electricity",
    note: "Prepaid token or postpaid bill. The meter’s name is checked before you pay.",
    wide: true,
  },
  {
    kind: "tv",
    title: "TV",
    note: "Renew or change bouquet. The smartcard’s name is checked first.",
  },
  {
    kind: "exam",
    title: "Exam PINs",
    note: "WAEC result checker and JAMB PINs, on your receipt.",
  },
];

/** Electricity's row shows this many company logos, then "+N". */
const WIDE_LOGOS = 8;

const NG = (kind: ServiceKind) => SERVICES.filter((s) => s.kind === kind && s.country === "NG");

function coverage(kind: ServiceKind): string {
  const names = [...new Set(NG(kind).map((s) => s.shortName))];
  if (kind === "electricity") return `${names.length} electricity companies`;
  return names.join(", ");
}

function logos(kind: ServiceKind, max: number): string[] {
  return [...new Set(NG(kind).flatMap((s) => (s.logo ? [s.logo] : [])))].slice(0, max);
}

export function BillTiles({ query }: { query?: string }) {
  return (
    <ul className="grid grid-cols-2 gap-3 sm:gap-4">
      {KINDS.map(({ kind, title, note, wide }) => (
        <li key={kind} className={cn(wide && "col-span-2")}>
          <Link
            href={query ? `/app/pay/${kind}?${query}` : `/app/pay/${kind}`}
            className="group relative flex h-full min-h-[150px] flex-col justify-between gap-5 overflow-hidden rounded-[28px] border border-border bg-card p-4 transition-all hover:-translate-y-0.5 hover:border-foreground/20 hover:shadow-[0_18px_40px_-24px_rgb(22_22_23/0.35)] sm:min-h-[180px] sm:p-5"
          >
            <span className="flex items-start justify-between gap-3">
              <span className={cn("flex items-center", wide ? "flex-wrap gap-1.5" : "-space-x-3 sm:-space-x-2")}>
                {logos(kind, wide ? WIDE_LOGOS : 4).map((logo) => (
                  <img
                    key={logo}
                    src={`/logos/${logo}`}
                    alt=""
                    width={44}
                    height={44}
                    className={cn(
                      "rounded-full bg-white object-contain",
                      wide ? "size-9 p-1 ring-1 ring-border sm:size-10" : "size-8 shrink-0 p-0.5 ring-2 ring-card sm:size-11",
                    )}
                  />
                ))}
                {wide && logos(kind, 99).length > WIDE_LOGOS ? (
                  <span className="grid h-9 place-items-center rounded-full bg-wash px-2.5 font-mono text-xs font-semibold text-muted-foreground sm:h-10">
                    +{logos(kind, 99).length - WIDE_LOGOS}
                  </span>
                ) : null}
              </span>
              <span className="grid size-9 shrink-0 place-items-center rounded-full bg-wash transition-colors group-hover:bg-foreground group-hover:text-background">
                <ArrowUpRight className="size-4" />
              </span>
            </span>
            <span>
              <span className="block font-display text-xl font-semibold tracking-[-0.03em] sm:text-2xl">{title}</span>
              <span className="mt-0.5 block text-sm font-medium text-foreground/70">{coverage(kind)}</span>
              <span className="mt-1 hidden text-sm text-muted-foreground sm:block">{note}</span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
