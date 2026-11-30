import { ArrowRight } from "lucide-react";
import Link from "next/link";

import { GITHUB_URL } from "@/config/site-links";

import { GitHubMark } from "./github-mark";
import { Wordmark } from "./wordmark";

/**
 * The close and the footer in one screen (the closing line above, the link columns below):
 * the main action set large across the page, then the links and the legal row. Every public page ends here.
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
      { href: "/demo", label: "Demo" },
      { href: "https://bridge.todokupay.xyz", label: "Todoku Bridge" },
      { href: "/#ai", label: "AI apps" },
      { href: "/scorecard", label: "Scorecard" },
      { href: "/docs", label: "Docs" },
      { href: GITHUB_URL, label: "GitHub" },
      { href: "/deck", label: "The deck" },
      { href: "/app/try", label: "Try it with ₦100" },
      { href: "/app/rewards", label: "QIE back and invites" },
    ],
  },
  {
    title: "Shops and groups",
    links: [
      { href: "/#more", label: "Sell for others" },
      { href: "/app/agent", label: "Open your shop" },
      { href: "/#more", label: "Group gifts" },
      { href: "/app/drops/new", label: "Start a drop" },
    ],
  },
];

export function ClosingFooter() {
  return (
    <footer className="closing lp-section border-t border-border" style={{ "--h": 1, "--hm": 2 } as React.CSSProperties}>
      <div className="wrap justify-between gap-16">
        {/* Row 1: the close */}
        <div>
          <h2 className="lp-h2 max-w-3xl">Pay your next bill with QIE.</h2>
          <p className="lp-lead mt-4">One signature from your wallet. If the bill doesn’t arrive, the money comes back.</p>
          <Link href="/app" className="lp-btn lp-btn-primary mt-10 h-16 w-full justify-between px-8 text-lg">
            Pay a bill <ArrowRight className="size-5" />
          </Link>
        </div>

        {/* Row 2: the links and the legal row */}
        <div className="space-y-10">
          <div className="grid grid-cols-2 gap-x-6 gap-y-10 md:grid-cols-[1.4fr_repeat(3,1fr)]">
            <div className="col-span-2 space-y-3 md:col-span-1">
              <Link href="/" aria-label="Todoku home" className="inline-flex min-h-11 items-center">
                <Wordmark />
              </Link>
              <p className="max-w-xs text-[15px] text-muted-foreground">
                <span lang="ja" translate="no">
                  届く
                </span>
                , to arrive. Bills in Nigeria, paid with QIE and held on QIE until they land.
              </p>
            </div>
            {COLUMNS.map((column) => (
              <nav key={column.title} aria-label={column.title}>
                <h3 className="lp-label">{column.title}</h3>
                <ul className="mt-2">
                  {column.links.map((link) => (
                    <li key={link.label}>
                      <Link href={link.href} className="flex min-h-10 items-center text-[15px] text-foreground/80 transition-colors hover:text-foreground">
                        <span className="lp-link">{link.label}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </nav>
            ))}
          </div>
          <div className="flex flex-col gap-2 border-t border-border pt-5 text-[13px] text-muted-foreground md:flex-row md:justify-between">
            <p className="flex flex-wrap items-center gap-x-2">
              © 2026 Todoku · Built on <span translate="no">QIE</span> ·
              <a
                href={GITHUB_URL}
                target="_blank"
                rel="noreferrer"
                className="inline-flex min-h-10 items-center gap-1.5 text-foreground/80 transition-colors hover:text-foreground"
              >
                <GitHubMark className="size-4" /> <span className="lp-link">Open source on GitHub</span>
              </a>
            </p>
            <p>Operator and biller names and logos belong to their owners.</p>
          </div>
        </div>
      </div>
    </footer>
  );
}
