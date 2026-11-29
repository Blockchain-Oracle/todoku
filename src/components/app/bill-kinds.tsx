/* eslint-disable @next/next/no-img-element -- small local logos */
import { ChevronRight } from "lucide-react";
import Link from "next/link";

import { SERVICES, type ServiceKind } from "@/config/services";
import { cn } from "@/lib/utils";

/**
 * The five bills as one compact list (NEAR Business's card rows): who it pays, in real logos side by side (never
 * clipped), its name, and what it covers. One card, not a wall of tiles.
 */

const KINDS: { kind: ServiceKind; title: string }[] = [
  { kind: "airtime", title: "Airtime" },
  { kind: "data", title: "Data" },
  { kind: "electricity", title: "Electricity" },
  { kind: "tv", title: "TV" },
  { kind: "exam", title: "Exam PINs" },
];

const NG = (kind: ServiceKind) => SERVICES.filter((s) => s.kind === kind && s.country === "NG");

function coverage(kind: ServiceKind): string {
  const names = [...new Set(NG(kind).map((s) => s.shortName))];
  if (kind === "electricity") return `${names.length} electricity companies`;
  return names.join(", ");
}

function logos(kind: ServiceKind): string[] {
  return [...new Set(NG(kind).flatMap((s) => (s.logo ? [s.logo] : [])))].slice(0, 4);
}

export function BillKinds({ className, query }: { className?: string; query?: string }) {
  return (
    <ul className={cn("divide-y divide-border overflow-hidden rounded-3xl border border-border bg-card", className)}>
      {KINDS.map(({ kind, title }) => (
        <li key={kind}>
          <Link href={query ? `/app/pay/${kind}?${query}` : `/app/pay/${kind}`} className="group flex items-center gap-4 px-4 py-3.5 transition-colors hover:bg-wash sm:px-5">
            <span className="min-w-0 flex-1">
              <span className="block font-semibold">{title}</span>
              <span className="block text-sm text-muted-foreground">{coverage(kind)}</span>
            </span>
            <span className="flex shrink-0 items-center gap-1">
              {logos(kind).map((logo) => (
                <img key={logo} src={`/logos/${logo}`} alt="" width={28} height={28} className="size-7 rounded-full bg-white object-contain p-0.5 ring-1 ring-border" />
              ))}
            </span>
            <ChevronRight className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
          </Link>
        </li>
      ))}
    </ul>
  );
}
