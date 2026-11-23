import Link from "next/link";
import { type ReactNode, Suspense } from "react";

import { SiteNav } from "./site-nav";
import { Wordmark } from "./wordmark";

/**
 * The frame for public pages (landing, scorecard): the floating nav and the footer. Pages own their own width so the
 * landing page can run full-bleed bands. No wallet code is loaded here.
 */

const COLUMNS: { title: string; links: { href: string; label: string }[] }[] = [
  {
    title: "Pay",
    links: [
      { href: "/app/pay/airtime", label: "Airtime" },
      { href: "/app/pay/data", label: "Data" },
      { href: "/app/pay/electricity", label: "Electricity" },
      { href: "/app/pay/tv", label: "TV" },
      { href: "/app/pay/exam", label: "Exam PINs" },
    ],
  },
  {
    title: "Todoku",
    links: [
      { href: "/#how", label: "How it works" },
      { href: "/scorecard", label: "Scorecard" },
      { href: "/app/try", label: "Try it with ₦100" },
      { href: "/app/rewards", label: "QIE back and invites" },
    ],
  },
  {
    title: "Shops",
    links: [
      { href: "/#shops", label: "Sell for others" },
      { href: "/app/agent", label: "Open your shop" },
    ],
  },
];

export function SiteFrame({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <Suspense fallback={null}>
        <SiteNav />
      </Suspense>
      <main className="flex-1">{children}</main>
      <footer className="mt-16 border-t border-border">
        <div className="mx-auto grid w-full max-w-6xl gap-10 px-5 py-12 md:grid-cols-[1.4fr_repeat(3,1fr)]">
          <div className="space-y-3">
            <Wordmark />
            <p className="max-w-xs text-sm text-muted-foreground">
              Arrives, or comes back. Bills in Nigeria paid with QIE, held in an escrow on QIE until they land.
            </p>
            <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-muted-foreground">届く · to arrive</p>
          </div>
          {COLUMNS.map((column) => (
            <nav key={column.title} aria-label={column.title} className="space-y-3">
              <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-muted-foreground">{column.title}</p>
              <ul className="space-y-2 text-sm">
                {column.links.map((link) => (
                  <li key={link.href}>
                    <Link href={link.href} className="text-foreground/80 transition-colors hover:text-foreground">
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>
      </footer>
    </div>
  );
}
