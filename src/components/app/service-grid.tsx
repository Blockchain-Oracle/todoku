import { ChevronRight, GraduationCap, Smartphone, Tv, Wifi, Zap } from "lucide-react";
import Link from "next/link";

import { SERVICES, type ServiceKind } from "@/config/services";

/**
 * The five things Todoku sells, as tiles (Fuse wallet's 2×2 grid, Refero 49265036). One dark symbol on a pale
 * disc (Wise's icon rule); the networks and billers are named under each title so people see what is covered.
 */

const KINDS: { kind: ServiceKind; title: string; icon: typeof Zap }[] = [
  { kind: "airtime", title: "Airtime", icon: Smartphone },
  { kind: "data", title: "Data", icon: Wifi },
  { kind: "electricity", title: "Electricity", icon: Zap },
  { kind: "tv", title: "TV", icon: Tv },
  { kind: "exam", title: "Exam PINs", icon: GraduationCap },
];

function coverage(kind: ServiceKind): string {
  const names = SERVICES.filter((s) => s.kind === kind && s.country === "NG").map((s) => s.shortName);
  if (kind === "electricity") return `${names.length} DisCos`;
  return [...new Set(names)].join(" · ");
}

export function ServiceGrid() {
  return (
    <section aria-labelledby="pay-for" className="space-y-3">
      <h2 id="pay-for" className="font-display text-xl font-bold tracking-tight">
        Pay for
      </h2>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {KINDS.map(({ kind, title, icon: Icon }, i) => (
          <li key={kind} className={i === KINDS.length - 1 ? "col-span-2 sm:col-span-1" : undefined}>
            <Link
              href={`/app/pay/${kind}`}
              className="group flex h-full flex-col gap-3 rounded-3xl border border-border bg-card p-4 transition-colors hover:bg-muted"
            >
              <span className="grid size-11 place-items-center rounded-full bg-wash">
                <Icon className="size-5 text-forest dark:text-lime" />
              </span>
              <span>
                <span className="flex items-center justify-between font-semibold">
                  {title}
                  <ChevronRight className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
                </span>
                <span className="mt-0.5 block text-xs text-muted-foreground">{coverage(kind)}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
