import Link from "next/link";

import { clientEnv } from "@/config/env";
import { ActivityLink } from "@/features/activity/activity-link";
import { WalletChip } from "@/features/wallets/wallet-chip";

import { ThemeToggle } from "./theme-toggle";
import { Wordmark } from "./wordmark";

/** The bridge's top bar: the mark on the left; Activity, Explorer, the way back to Todoku and the wallet on the right. */
export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 border-b border-border bg-background pt-[env(safe-area-inset-top)]">
      <div className="wrap flex h-16 items-center justify-between gap-4">
        <Link href="/" aria-label="Todoku Bridge home" className="rounded-full focus-visible:outline-2">
          <Wordmark />
        </Link>
        <div className="flex items-center gap-1 sm:gap-2">
          <ActivityLink />
          <Link href="/explorer" className="hit-44 inline-flex items-center rounded-full px-3 text-sm font-medium text-muted-foreground hover:text-foreground">
            Explorer
          </Link>
          <a
            href={clientEnv.NEXT_PUBLIC_TODOKU_URL}
            className="hit-44 hidden items-center rounded-full px-3 text-sm font-medium text-muted-foreground hover:text-foreground sm:inline-flex"
          >
            Pay bills with QIE
          </a>
          <ThemeToggle />
          <WalletChip />
        </div>
      </div>
    </header>
  );
}
