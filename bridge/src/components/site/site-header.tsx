import { ArrowLeftRight, Compass } from "lucide-react";
import Link from "next/link";

import { clientEnv } from "@/config/env";
import { ActivityLink } from "@/features/activity/activity-link";
import { WalletChip } from "@/features/wallets/wallet-chip";

import { ThemeToggle } from "./theme-toggle";
import { Wordmark } from "./wordmark";

/** The app's top bar: the mark (back to the landing) on the left; Bridge, Activity, Explorer, Todoku and the wallet on the right. */
export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 border-b border-border bg-background pt-[env(safe-area-inset-top)]">
      <div className="wrap flex h-16 items-center justify-between gap-4">
        <Link href="/" aria-label="Todoku Bridge home" className="rounded-full focus-visible:outline-2">
          <Wordmark className="max-sm:text-[1.2rem]" />
        </Link>
        <div className="flex items-center gap-0.5 sm:gap-2">
          <Link href="/app" aria-label="Bridge" className="hit-44 inline-flex items-center rounded-full px-2 text-sm font-medium text-muted-foreground hover:text-foreground sm:px-3">
            <ArrowLeftRight aria-hidden className="size-[18px] sm:hidden" />
            <span className="max-sm:hidden">Bridge</span>
          </Link>
          <ActivityLink />
          <Link href="/explorer" aria-label="Explorer" className="hit-44 inline-flex items-center rounded-full px-2 text-sm font-medium text-muted-foreground hover:text-foreground sm:px-3">
            <Compass aria-hidden className="size-[18px] sm:hidden" />
            <span className="max-sm:hidden">Explorer</span>
          </Link>
          <a
            href={clientEnv.NEXT_PUBLIC_TODOKU_URL}
            className="hit-44 hidden items-center rounded-full px-3 text-sm font-medium text-muted-foreground hover:text-foreground sm:inline-flex"
          >
            Pay bills with QIE
          </a>
          {/* On a phone the theme switch lives in the footer, so the bar fits. */}
          <span className="max-sm:hidden">
            <ThemeToggle />
          </span>
          <WalletChip />
        </div>
      </div>
    </header>
  );
}
